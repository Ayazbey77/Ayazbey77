<?php
declare(strict_types=1);

namespace Ayaz;

/**
 * Firma (ekip) yönetimi: firma oluşturma, davet kodu ile katılım, üyeler, plan kotası.
 * Firma üyeleri, "firmayla paylaş" işaretli projeleri görebilir ve düzenleyebilir; silme yalnızca proje sahibine aittir.
 * Ödeme/abonelik tahsilatı harici ücretli servis gerektirdiğinden kapsam dışıdır; plan kotaları config ile yönetilir.
 */
final class Firms
{
    public static function planLimits(?array $u): array
    {
        $plan = 'bireysel';
        if ($u && !empty($u['firm_id'])) {
            $f = Db::one('SELECT plan FROM firms WHERE id = ?', [$u['firm_id']]);
            $plan = $f['plan'] ?? 'standart';
        }
        $plans = Config::get('plans', []);
        $lim = is_array($plans) && isset($plans[$plan]) && is_array($plans[$plan]) ? $plans[$plan] : [];
        return ['plan' => $plan, 'projects' => isset($lim['projects']) ? (int) $lim['projects'] : null, 'members' => isset($lim['members']) ? (int) $lim['members'] : null];
    }

    public static function get(array $u): array
    {
        if (empty($u['firm_id'])) return ['ok' => true, 'firm' => null, 'limits' => self::planLimits($u)];
        $f = Db::one('SELECT id, name, plan, created_at FROM firms WHERE id = ?', [$u['firm_id']]);
        $members = Db::all('SELECT id, name, email, firm_role FROM users WHERE firm_id = ? ORDER BY firm_role DESC, name', [$u['firm_id']]);
        $invites = $u['firm_role'] === 'owner' ? Db::all('SELECT code, email, created_at FROM firm_invites WHERE firm_id = ? AND used_at IS NULL ORDER BY id DESC LIMIT 20', [$u['firm_id']]) : [];
        return ['ok' => true, 'firm' => $f + ['role' => $u['firm_role']], 'members' => $members, 'invites' => $invites, 'limits' => self::planLimits($u)];
    }

    public static function create(array $u, array $b): array
    {
        if (!empty($u['firm_id'])) throw new HttpError(409, 'Zaten bir firmaya üyesiniz.');
        $name = V::str($b['name'] ?? '', 160, true, 'Firma adı');
        $id = Db::insert('INSERT INTO firms (name, plan, created_at) VALUES (?, ?, ?)', [$name, (string) Config::get('app.default_plan', 'standart'), Db::now()]);
        Db::exec("UPDATE users SET firm_id = ?, firm_role = 'owner' WHERE id = ?", [$id, $u['id']]);
        return self::get(Auth::require());
    }

    public static function invite(array $u, array $b): array
    {
        if (empty($u['firm_id']) || $u['firm_role'] !== 'owner') throw new HttpError(403, 'Yalnızca firma yöneticisi davet oluşturabilir.');
        $lim = self::planLimits($u);
        $count = (int) (Db::one('SELECT COUNT(*) AS c FROM users WHERE firm_id = ?', [$u['firm_id']])['c'] ?? 0);
        if ($lim['members'] !== null && $count >= $lim['members']) throw new HttpError(402, "Plan üye sınırına ulaşıldı ({$lim['members']}).");
        $day = (int) (Db::one('SELECT COUNT(*) AS c FROM firm_invites WHERE firm_id = ? AND created_at > ?', [$u['firm_id'], gmdate('Y-m-d H:i:s', time() - 86400)])['c'] ?? 0);
        if ($day >= 30) throw new HttpError(429, 'Günlük davet sınırına ulaşıldı.');
        $email = isset($b['email']) && $b['email'] !== '' ? V::email($b['email']) : null;
        $code = strtoupper(bin2hex(random_bytes(8)));
        Db::exec('INSERT INTO firm_invites (firm_id, code, email, created_by, created_at) VALUES (?, ?, ?, ?, ?)', [$u['firm_id'], $code, $email, $u['id'], Db::now()]);
        if ($email) Jobs::enqueue($u, 'mail', ['to' => $email, 'subject' => 'AYAZ STUDIO firma daveti', 'body' => "AYAZ STUDIO'da bir firmaya davet edildiniz. Hesabınızla giriş yapıp Hesap ekranında şu kodu girin: $code"]);
        return ['ok' => true, 'code' => $code];
    }

    public static function join(array $u, array $b): array
    {
        if (!empty($u['firm_id'])) throw new HttpError(409, 'Zaten bir firmaya üyesiniz.');
        $code = strtoupper(V::str($b['code'] ?? '', 16, true, 'Davet kodu'));
        $inv = Db::one('SELECT id, firm_id, email FROM firm_invites WHERE code = ? AND used_at IS NULL', [$code]);
        if (!$inv) throw new HttpError(404, 'Davet kodu geçersiz veya kullanılmış.');
        if ($inv['email'] && strtolower($inv['email']) !== strtolower($u['email'])) throw new HttpError(403, 'Bu davet başka bir e-posta adresine ait.');
        Db::exec('UPDATE firm_invites SET used_at = ? WHERE id = ?', [Db::now(), $inv['id']]);
        Db::exec("UPDATE users SET firm_id = ?, firm_role = 'member' WHERE id = ?", [$inv['firm_id'], $u['id']]);
        return self::get(Auth::require());
    }

    public static function leave(array $u): array
    {
        if (empty($u['firm_id'])) throw new HttpError(409, 'Bir firmaya üye değilsiniz.');
        if ($u['firm_role'] === 'owner') {
            $others = (int) (Db::one('SELECT COUNT(*) AS c FROM users WHERE firm_id = ? AND id <> ?', [$u['firm_id'], $u['id']])['c'] ?? 0);
            if ($others) throw new HttpError(409, 'Firmada başka üyeler varken yönetici ayrılamaz.');
        }
        Db::exec('UPDATE projects SET firm_id = NULL WHERE user_id = ?', [$u['id']]);
        Db::exec('UPDATE users SET firm_id = NULL, firm_role = NULL WHERE id = ?', [$u['id']]);
        return ['ok' => true];
    }
}

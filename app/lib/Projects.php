<?php
declare(strict_types=1);

namespace Ayaz;

/** Proje kayıtları – her sorgu kullanıcı kimliğiyle sınırlandırılır (yetki kontrolü). */
final class Projects
{
    private const MAX_JSON = 6 * 1024 * 1024;
    private const MAX_VERSIONS = 30;

    public static function list(array $u): array
    {
        $rows = Db::all('SELECT p.id, p.name, p.building_type, p.created_at, p.updated_at, p.user_id, p.firm_id, u.name AS owner_name FROM projects p JOIN users u ON u.id = p.user_id WHERE p.deleted_at IS NULL AND (p.user_id = ? OR (p.firm_id IS NOT NULL AND p.firm_id = ?)) ORDER BY p.updated_at DESC LIMIT 500', [$u['id'], (int) ($u['firm_id'] ?? 0)]);
        return ['ok' => true, 'projects' => array_map(fn ($r) => ['id' => (int) $r['id'], 'name' => $r['name'], 'building_type' => $r['building_type'], 'created_at' => $r['created_at'], 'updated_at' => $r['updated_at'], 'mine' => (int) $r['user_id'] === (int) $u['id'], 'shared' => $r['firm_id'] !== null, 'owner_name' => $r['owner_name']], $rows)];
    }

    /** Okuma/yazma yetkisi: sahibi veya projeyi paylaşan firmanın üyesi */
    private static function access(array $u, int $id): array
    {
        $r = Db::one('SELECT id, user_id, firm_id FROM projects WHERE id = ? AND deleted_at IS NULL', [$id]);
        if (!$r) throw new HttpError(404, 'Proje bulunamadı.');
        $own = (int) $r['user_id'] === (int) $u['id'];
        $firm = $r['firm_id'] !== null && !empty($u['firm_id']) && (int) $r['firm_id'] === (int) $u['firm_id'];
        if (!$own && !$firm) throw new HttpError(404, 'Proje bulunamadı.');
        return $r + ['own' => $own];
    }

    public static function get(array $u, int $id): array
    {
        $acc = self::access($u, $id);
        $r = Db::one('SELECT id, name, building_type, data, created_at, updated_at, firm_id FROM projects WHERE id = ?', [$id]);
        $r['mine'] = $acc['own'];
        $r['id'] = (int) $r['id'];
        $r['data'] = json_decode((string) $r['data'], true);
        return ['ok' => true, 'project' => $r];
    }

    public static function save(array $u, array $b): array
    {
        $name = V::str($b['name'] ?? '', 160, true, 'Proje adı');
        $type = V::str($b['building_type'] ?? 'apartman', 40, false, 'Yapı türü');
        if (!in_array($type, ['apartman', 'villa', 'ticari'], true)) throw new HttpError(422, 'Geçersiz yapı türü.');
        $share = !empty($b['share_with_firm']) && !empty($u['firm_id']);
        $data = $b['data'] ?? null;
        if (!is_array($data) || !isset($data['parcel'], $data['zoning'])) throw new HttpError(422, 'Geçersiz proje verisi.');
        unset($data['serverId']);
        $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || strlen($json) > self::MAX_JSON) throw new HttpError(413, 'Proje verisi çok büyük.');
        $now = Db::now();
        $id = isset($b['id']) && $b['id'] !== null ? V::id($b['id']) : null;
        $pdo = Db::pdo();
        $pdo->beginTransaction();
        try {
            if ($id) {
                $acc = self::access($u, $id);
                Db::exec('UPDATE projects SET name = ?, building_type = ?, data = ?, schema_version = ?, updated_at = ? WHERE id = ?', [$name, $type, $json, (int) ($data['schema'] ?? 1), $now, $id]);
                if ($acc['own']) Db::exec('UPDATE projects SET firm_id = ? WHERE id = ?', [$share ? (int) $u['firm_id'] : null, $id]);
            } else {
                $lim = Firms::planLimits($u);
                $cnt = (int) (Db::one('SELECT COUNT(*) AS c FROM projects WHERE user_id = ? AND deleted_at IS NULL', [$u['id']])['c'] ?? 0);
                if ($lim['projects'] !== null && $cnt >= $lim['projects']) throw new HttpError(402, "Plan proje sınırına ulaşıldı ({$lim['projects']}).");
                $id = Db::insert('INSERT INTO projects (user_id, name, building_type, data, schema_version, created_at, updated_at, firm_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [$u['id'], $name, $type, $json, (int) ($data['schema'] ?? 1), $now, $now, $share ? (int) $u['firm_id'] : null]);
            }
            Db::exec('INSERT INTO project_versions (project_id, data, created_at) VALUES (?, ?, ?)', [$id, $json, $now]);
            // Eski sürümleri buda
            $old = Db::all('SELECT id FROM project_versions WHERE project_id = ? ORDER BY id DESC', [$id]);
            foreach (array_slice($old, self::MAX_VERSIONS) as $o) Db::exec('DELETE FROM project_versions WHERE id = ?', [$o['id']]);
            $pdo->commit();
        } catch (\Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return ['ok' => true, 'id' => $id, 'updated_at' => $now];
    }

    public static function delete(array $u, int $id): array
    {
        $n = Db::exec('UPDATE projects SET deleted_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [Db::now(), $id, $u['id']]);
        if (!$n) throw new HttpError(404, 'Proje bulunamadı.');
        return ['ok' => true];
    }

    public static function versions(array $u, int $id): array
    {
        self::access($u, $id);
        $rows = Db::all('SELECT id, created_at FROM project_versions WHERE project_id = ? ORDER BY id DESC', [$id]);
        return ['ok' => true, 'versions' => $rows];
    }
}

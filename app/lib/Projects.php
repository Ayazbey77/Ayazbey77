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
        $rows = Db::all('SELECT id, name, building_type, created_at, updated_at FROM projects WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 500', [$u['id']]);
        return ['ok' => true, 'projects' => array_map(fn ($r) => ['id' => (int) $r['id']] + $r, $rows)];
    }

    public static function get(array $u, int $id): array
    {
        $r = Db::one('SELECT id, name, building_type, data, created_at, updated_at FROM projects WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [$id, $u['id']]);
        if (!$r) throw new HttpError(404, 'Proje bulunamadı.');
        $r['id'] = (int) $r['id'];
        $r['data'] = json_decode((string) $r['data'], true);
        return ['ok' => true, 'project' => $r];
    }

    public static function save(array $u, array $b): array
    {
        $name = V::str($b['name'] ?? '', 160, true, 'Proje adı');
        $type = V::str($b['building_type'] ?? 'apartman', 40, false, 'Yapı türü');
        if (!in_array($type, ['apartman', 'villa', 'ticari'], true)) throw new HttpError(422, 'Geçersiz yapı türü.');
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
                $own = Db::one('SELECT id FROM projects WHERE id = ? AND user_id = ? AND deleted_at IS NULL', [$id, $u['id']]);
                if (!$own) throw new HttpError(404, 'Proje bulunamadı.');
                Db::exec('UPDATE projects SET name = ?, building_type = ?, data = ?, schema_version = ?, updated_at = ? WHERE id = ? AND user_id = ?', [$name, $type, $json, (int) ($data['schema'] ?? 1), $now, $id, $u['id']]);
            } else {
                $id = Db::insert('INSERT INTO projects (user_id, name, building_type, data, schema_version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [$u['id'], $name, $type, $json, (int) ($data['schema'] ?? 1), $now, $now]);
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
        if (!Db::one('SELECT id FROM projects WHERE id = ? AND user_id = ?', [$id, $u['id']])) throw new HttpError(404, 'Proje bulunamadı.');
        $rows = Db::all('SELECT id, created_at FROM project_versions WHERE project_id = ? ORDER BY id DESC', [$id]);
        return ['ok' => true, 'versions' => $rows];
    }
}

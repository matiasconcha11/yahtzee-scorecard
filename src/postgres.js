export function postgresStatement(sql) {
  if (sql.startsWith("SELECT payload FROM games WHERE"))
    return `SELECT payload FROM games WHERE (payload::jsonb->>'source'='room' AND EXISTS(SELECT 1 FROM jsonb_array_elements(payload::jsonb->'players') p WHERE p->>'id'=$1)) OR (payload::jsonb->>'source'='local' AND (payload::jsonb->>'owner'=$2 OR LEFT(id,LENGTH($3))=$4)) ORDER BY finished_at DESC LIMIT 1000`;
  const ignore = sql.startsWith("INSERT OR IGNORE");
  let index = 0;
  return (
    sql
      .replace("INSERT OR IGNORE", "INSERT")
      .replace(/\?/g, () => `$${++index}`) +
    (ignore ? " ON CONFLICT (id) DO NOTHING" : "")
  );
}
export function postgresDatabase(execute) {
  return {
    prepare(sql) {
      const query = postgresStatement(sql);
      return {
        bind(...params) {
          return {
            async first() {
              return (await execute(query, params)).rows[0] || null;
            },
            async all() {
              return { results: (await execute(query, params)).rows };
            },
            async run() {
              const result = await execute(query, params);
              return {
                meta: { changes: result.rowCount ?? result.affectedRows ?? 0 },
              };
            },
          };
        },
      };
    },
  };
}

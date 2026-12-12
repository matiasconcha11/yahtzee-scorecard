export function measureDatabase(database, metrics) {
  return {
    prepare(sql) {
      return {
        bind(...params) {
          const statement = database.prepare(sql).bind(...params);
          return Object.fromEntries(
            ["first", "all", "run"].map((method) => [
              method,
              async () => {
                const started = performance.now();
                metrics.queries++;
                try {
                  return await statement[method]();
                } finally {
                  metrics.databaseMs += performance.now() - started;
                }
              },
            ]),
          );
        },
      };
    },
  };
}

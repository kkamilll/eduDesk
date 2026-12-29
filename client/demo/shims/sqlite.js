// Interfejs node:sqlite na bazie sql.js (SQLite w WebAssembly). Baza istnieje tylko w pamięci karty.
let SQL;
export const use = (sql) => { SQL = sql; };

/** Błędy z tymi samymi kodami co w node:sqlite, bo rozpoznaje je errorHandler.js. */
function sqliteError(err) {
  const errcode = err.message.startsWith('UNIQUE') ? 2067 : /constraint/i.test(err.message) ? 19 : 1;
  return Object.assign(new Error(err.message), { code: 'ERR_SQLITE_ERROR', errcode });
}

export class DatabaseSync {
  isOpen = true;
  #db = new SQL.Database();
  #statements = new Map(); // powtarzane zapytania nie zajmują kolejnej pamięci

  exec(sql) { this.#db.exec(sql); }
  close() { this.#db.close(); }
  prepare(sql) {
    const db = this.#db;
    if (!this.#statements.has(sql)) this.#statements.set(sql, db.prepare(sql));
    const st = this.#statements.get(sql);
    const all = (...params) => {
      const rows = [];
      try {
        st.bind(params);
        while (st.step()) rows.push(st.getAsObject());
      } catch (err) { throw sqliteError(err); } finally { st.reset(); }
      return rows;
    };
    return {
      all,
      get: (...params) => all(...params)[0],
      run(...params) {
        all(...params);
        return { changes: db.getRowsModified(), lastInsertRowid: db.exec('SELECT last_insert_rowid()')[0].values[0][0] };
      },
    };
  }
}

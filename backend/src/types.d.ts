declare module 'sql.js' {
  export interface SqlStatement {
    bind(params?: (string | number | null)[]): void;
    step(): boolean;
    getAsObject(): Record<string, unknown>;
    free(): void;
  }
  export interface Database {
    run(sql: string, params?: (string | number | null)[]): void;
    prepare(sql: string): SqlStatement;
    export(): Uint8Array;
  }
  export default function initSqlJs(): Promise<{
    Database: new (data?: Uint8Array) => Database;
  }>;
}

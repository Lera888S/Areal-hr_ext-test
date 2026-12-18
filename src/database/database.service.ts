import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor() {
    this.pool = new Pool({
      host: process.env.DB_HOST ?? process.env.POSTGRES_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? process.env.POSTGRES_PORT ?? 5432),
      database: process.env.DB_NAME ?? process.env.POSTGRES_DB ?? 'areal_hr',
      user: process.env.DB_USER ?? process.env.POSTGRES_USER ?? 'areal_hr_user',
      password: process.env.DB_PASSWORD ?? process.env.POSTGRES_PASSWORD ?? 'change_me_locally',
      max: Number(process.env.DB_POOL_MAX ?? 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });

    this.pool.on('error', (error) => {
      // An idle client error should not terminate the API process.
      console.error('[postgres] Unexpected pool error:', error.message);
    });
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values: any[] = [],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, values);
  }

  async getClient(): Promise<PoolClient> {
    return this.pool.connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}

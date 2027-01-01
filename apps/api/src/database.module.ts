import { type DynamicModule, Global, Module, type OnApplicationShutdown } from '@nestjs/common';
import { applicationSource, DataSource } from '@second-opinion/database';

async function connect(url: string): Promise<DataSource> {
  try {
    return await applicationSource(url).initialize();
  } catch (cause) {
    throw new Error('Could not connect to the database. Check it and DATABASE_URL.', { cause });
  }
}

// Features ask for DataSource in their constructor. This module never changes tables.
@Global()
@Module({})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(private readonly database: DataSource) {}

  static register(url: string): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [{ provide: DataSource, useFactory: () => connect(url) }],
      exports: [DataSource],
    };
  }

  async onApplicationShutdown() {
    await this.database.destroy();
  }
}

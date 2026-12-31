import { type DynamicModule, Global, Module, type OnApplicationShutdown } from '@nestjs/common';
import { applicationSource, DataSource, type EntitySchema } from '@second-opinion/database';

async function connect(url: string, entities: EntitySchema[]): Promise<DataSource> {
  try {
    return await applicationSource(url, entities).initialize();
  } catch (cause) {
    throw new Error('Could not connect to the database. Check it and DATABASE_URL.', { cause });
  }
}

// Features ask for DataSource in their constructor. This module never changes tables.
@Global()
@Module({})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(private readonly database: DataSource) {}

  static register(url: string, entities: EntitySchema[]): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [{ provide: DataSource, useFactory: () => connect(url, entities) }],
      exports: [DataSource],
    };
  }

  async onApplicationShutdown() {
    await this.database.destroy();
  }
}

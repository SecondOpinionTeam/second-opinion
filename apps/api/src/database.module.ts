import { type DynamicModule, Global, Module, type OnApplicationShutdown } from '@nestjs/common';
import {
  appAccount,
  applicationSource,
  DataSource,
  type EntitySchema,
} from '@second-opinion/database';

async function connect(url: string, entities: EntitySchema[]): Promise<DataSource> {
  const database = applicationSource(url, entities);
  let account: string;
  try {
    await database.initialize();
    [{ account }] = await database.query('SELECT current_user AS account');
  } catch (cause) {
    throw new Error('Could not connect to the database. Check it and DATABASE_URL.', { cause });
  }
  // Any other account, such as the one for migrations, could do more than the app should.
  if (account !== appAccount) {
    await database.destroy();
    throw new Error(`DATABASE_URL must use the account ${appAccount}, not ${account}.`);
  }
  return database;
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

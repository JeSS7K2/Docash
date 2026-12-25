import { Database, type DatabaseAdapter } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import schema from './schema';
import Account from './models/Account';
import Category from './models/Category';
import Transaction from './models/Transaction';
import TransferRecord from './models/TransferRecord';
import Budget from './models/Budget';
import RecurringRule from './models/RecurringRule';
import Goal from './models/Goal';
import User from './models/User';
import StreakSettings from './models/StreakSettings';
import DailyReview from './models/DailyReview';
import MilestoneUnlock from './models/MilestoneUnlock';
import TransactionFxEdit from './models/TransactionFxEdit';
import TransferFxEdit from './models/TransferFxEdit';
import Subscription from './models/Subscription';
import SubscriptionCharge from './models/SubscriptionCharge';

/**
 * DB en memoria para Jest. Nunca importar database.ts (SQLite nativo) en tests.
 * Loki ignora los PRAGMAs/índices SQL: el rendimiento se mide en dispositivo.
 */
export function createTestDatabase(testSchema = schema): Database {
  // useIncrementalIndexedDB:false está deprecated en 0.27 pero es lo que
  // garantiza memoria pura en Jest/node. El warning es ruido aceptado.
  const adapter = new LokiJSAdapter({
    schema: testSchema,
    useWebWorker: false,
    useIncrementalIndexedDB: false,
  });
  return databaseWithAdapter(adapter);
}

export function databaseWithAdapter(adapter: DatabaseAdapter): Database {
  return new Database({
    adapter,
    modelClasses: [User, Account, Category, Transaction, TransferRecord, Budget, RecurringRule, Goal, StreakSettings, DailyReview, MilestoneUnlock, TransactionFxEdit, TransferFxEdit, Subscription, SubscriptionCharge]
      .filter(model => adapter.schema.tables[model.table]),
  });
}

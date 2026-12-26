import User from './models/User';
import Account from './models/Account';
import Category from './models/Category';
import Transaction from './models/Transaction';
import TransferRecord from './models/TransferRecord';
import Budget from './models/Budget';
import RecurringRule from './models/RecurringRule';
import Goal from './models/Goal';
import StreakSettings from './models/StreakSettings';
import DailyReview from './models/DailyReview';
import MilestoneUnlock from './models/MilestoneUnlock';
import TransactionFxEdit from './models/TransactionFxEdit';
import TransferFxEdit from './models/TransferFxEdit';
import Subscription from './models/Subscription';
import SubscriptionCharge from './models/SubscriptionCharge';
import AssistantExecution from './models/AssistantExecution';
import { AgentFeedback, AgentMemory, ChatMessageRecord, ChatThread } from './models/agent';

/** Modelos de la app. Única lista: la usan SQLite, la PWA y las pruebas. */
export const modelClasses = [
  User, Account, Category, Transaction, TransferRecord, Budget, RecurringRule, Goal,
  StreakSettings, DailyReview, MilestoneUnlock, TransactionFxEdit, TransferFxEdit,
  Subscription, SubscriptionCharge, AssistantExecution,
  ChatThread, ChatMessageRecord, AgentMemory, AgentFeedback,
];

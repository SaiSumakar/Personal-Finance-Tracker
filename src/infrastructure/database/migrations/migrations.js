// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import m0000 from './20261217160612_init/migration.sql';
import m0001 from './20261217162859_ledger/migration.sql';

  export default {
    migrations: {
      "20261217160612_init": m0000,
"20261217162859_ledger": m0001
}
  }
  
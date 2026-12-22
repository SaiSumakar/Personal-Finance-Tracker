// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import m0000 from './20261217160612_init/migration.sql';
import m0001 from './20261217162859_ledger/migration.sql';
import m0002 from './20261218195040_drop_icon/migration.sql';
import m0003 from './20261221095659_repeating/migration.sql';
import m0004 from './20261221113254_repeating_due/migration.sql';
import m0005 from './20261222044248_soft_delete/migration.sql';
import m0006 from './20261222072933_balance_as_of/migration.sql';

  export default {
    migrations: {
      "20261217160612_init": m0000,
"20261217162859_ledger": m0001,
"20261218195040_drop_icon": m0002,
"20261221095659_repeating": m0003,
"20261221113254_repeating_due": m0004,
"20261222044248_soft_delete": m0005,
"20261222072933_balance_as_of": m0006
}
  }
  
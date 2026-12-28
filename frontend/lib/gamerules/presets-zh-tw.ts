import type { GameruleTranslations } from ".";

/**
 * Text adapted from Minecraft Wiki contributors, CC BY-NC-SA 3.0.
 * Uses the Java Edition effect when the in-game description is missing.
 * @see https://zh.minecraft.wiki/w/游戏规则?oldid=1557500&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则?oldid=1171974&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则/allowFireTicksAwayFromPlayer?oldid=1529274&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则/disableElytraMovementCheck?oldid=1529275&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则/disablePlayerMovementCheck?oldid=1529276&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则/disableRaids?oldid=1529277&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则/doFireTick?oldid=1529278&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则/spawnChunkRadius?oldid=1194456&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则/drowning_damage?oldid=1487959&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则/fire_spread_radius_around_player?oldid=1529282&variant=zh-tw
 * @see https://zh.minecraft.wiki/w/游戏规则/max_minecart_speed?oldid=1558123&variant=zh-tw
 * @see https://creativecommons.org/licenses/by-nc-sa/3.0/
 */
export const wikiUrl = "https://zh.minecraft.wiki/w/游戏规则?variant=zh-tw";

const gamerulePresets: GameruleTranslations = {
  advance_time: {
    name: "日夜交替",
    description: "是否讓日夜交替、月相隨時間變化。"
  },
  advance_weather: {
    name: "更新天氣",
    description: "天氣能否自然變化。"
  },
  allow_entering_nether_using_portals: {
    name: "允許進入地獄",
    description: "實體能否透過地獄傳送門進入地獄。"
  },
  block_drops: {
    name: "掉落方塊",
    description: "控制方塊資源掉落，包含經驗球。"
  },
  block_explosion_drop_decay: {
    name: "在與方塊互動的爆炸中，部分方塊不會掉落成戰利品",
    description: "在與方塊相互作用引發的爆炸中，會遺失部分被摧毀方塊的掉落物。"
  },
  command_block_output: {
    name: "記錄指令方塊輸出",
    description: "指令方塊執行指令時，是否在聊天欄中通知管理員。"
  },
  command_blocks_work: {
    name: "啟用指令方塊",
    description: "是否允許指令方塊執行指令。"
  },
  drowning_damage: {
    name: "造成溺水傷害",
    description: "玩家溺水時是否受到傷害。"
  },
  elytra_movement_check: {
    name: "啟用鞘翅移動檢測",
    description: "伺服器是否檢查玩家使用鞘翅飛行時的速度。"
  },
  ender_pearls_vanish_on_death: {
    name: "拋出的終界珍珠在死亡時消失",
    description: "玩家拋出的終界珍珠是否在玩家死亡時消失。"
  },
  entity_drops: {
    name: "掉落實體裝備",
    description: "控制礦車（包含內容物）、物品展示框、船等的物品掉落。"
  },
  fall_damage: {
    name: "造成摔落傷害",
    description: "玩家從高處摔落時是否受到傷害。"
  },
  fire_damage: {
    name: "造成火焰傷害",
    description: "玩家是否受到火焰傷害。"
  },
  fire_spread_radius_around_player: {
    name: "火焰蔓延半徑",
    description: "控制玩家周圍火焰蔓延、自然熄滅和熔岩生火的半徑（格）。設為0可停用火焰更新，設為-1則不限距離。"
  },
  forgive_dead_players: {
    name: "原諒死者",
    description: "當目標玩家在附近死亡後，被其激怒的中立生物將息怒。"
  },
  freeze_damage: {
    name: "造成冰凍傷害",
    description: "玩家是否受到冰凍傷害。"
  },
  global_sound_events: {
    name: "全域聲音事件",
    description: "當特定遊戲事件發生時，例如生成 Boss，聲音可以在任何地方被聽見。"
  },
  immediate_respawn: {
    name: "立即重生",
    description: "玩家死亡後是否跳過死亡介面，直接重生。"
  },
  keep_inventory: {
    name: "死亡後保留物品欄",
    description: "玩家死亡後是否保留物品和經驗。"
  },
  lava_source_conversion: {
    name: "流動熔岩轉化成熔岩源",
    description: "流動熔岩在被兩個熔岩源包圍時，會轉化成熔岩源。"
  },
  limited_crafting: {
    name: "需要配方才能合成",
    description: "若啟用，玩家將只能合成已解鎖的配方。"
  },
  locator_bar: {
    name: "啟用玩家定位條",
    description: "啟用後，畫面上會顯示指示玩家方位的定位條。"
  },
  log_admin_commands: {
    name: "記錄管理員指令",
    description: "是否將管理員執行的指令寫入伺服器日誌。"
  },
  max_block_modifications: {
    name: "指令修改方塊數量限制",
    description: "單個指令（例如 fill 或是 clone）最多能修改的方塊數量。"
  },
  max_command_forks: {
    name: "指令的上下文上限",
    description: "「execute as」等指令使用的上下文最大數量。"
  },
  max_command_sequence_length: {
    name: "指令連鎖大小限制",
    description: "套用於連鎖型指令方塊及函數。"
  },
  max_entity_cramming: {
    name: "實體擠壓上限",
    description: "可推動的實體擠在一起時，超過此數量就會造成擠壓傷害。設為0可停用擠壓傷害。"
  },
  max_minecart_speed: {
    name: "礦車最大速度",
    description: "礦車在鐵軌上的最高速度（格/秒）。水下的最高速度減半。"
  },
  max_snow_accumulation_height: {
    name: "積雪厚度",
    description: "降雪時，地面上的積雪最多累積至此處指定的層數。"
  },
  mob_drops: {
    name: "掉落生物戰利品",
    description: "控制生物資源掉落，包含經驗球。"
  },
  mob_explosion_drop_decay: {
    name: "在生物的爆炸中，部分方塊不會掉落成戰利品",
    description: "在生物引發的爆炸中，會遺失部分被摧毀方塊的掉落物。"
  },
  mob_griefing: {
    name: "允許生物的破壞行為",
    description: "生物能否放置、改變或破壞方塊，以及撿拾物品。停用後村民無法撿拾食物，會影響繁殖。"
  },
  natural_health_regeneration: {
    name: "自然回血",
    description: "玩家在飢餓值足夠時能否自然恢復生命值。不影響金蘋果等其他治療效果。"
  },
  player_movement_check: {
    name: "啟用玩家移動檢測",
    description: "伺服器是否檢查並限制玩家的移動速度。"
  },
  players_nether_portal_creative_delay: {
    name: "創造模式玩家使用地獄傳送門的等待時間",
    description: "創造模式玩家使用地獄傳送門前往其他維度前，需要站在其中的等待時間（以刻為單位）。"
  },
  players_nether_portal_default_delay: {
    name: "非創造模式玩家使用地獄傳送門的等待時間",
    description: "非創造模式玩家通過地獄傳送門前往其他維度前，需要站在其中的等待時間（以刻為單位）。"
  },
  players_sleeping_percentage: {
    name: "睡眠比例",
    description: "跳過夜晚所需的入睡玩家比例。設為0時只需一人入睡，超過100時無法透過睡覺跳過夜晚。"
  },
  projectiles_can_break_blocks: {
    name: "投射物是否能破壞方塊",
    description: "投射物能否破壞歌萊花、鐘乳石和飾紋陶罐。"
  },
  pvp: {
    name: "啟用 PvP",
    description: "控制玩家是否能互相傷害。"
  },
  raids: {
    name: "啟用突襲",
    description: "是否允許觸發突襲。"
  },
  random_tick_speed: {
    name: "隨機刻速率",
    description: "每遊戲刻在每個區段內嘗試隨機刻的次數，影響植物生長和樹葉腐爛等。設為0可停用隨機刻。"
  },
  reduced_debug_info: {
    name: "簡化除錯資訊",
    description: "限制除錯畫面的內容。"
  },
  respawn_radius: {
    name: "重生點半徑",
    description: "玩家首次進入世界或沒有個人重生點時，在世界重生點周圍生成的半徑（格）。"
  },
  send_command_feedback: {
    name: "回傳指令回饋",
    description: "玩家執行指令後是否在聊天欄中看到回饋。也影響指令方塊是否儲存輸出。"
  },
  show_advancement_messages: {
    name: "進度通知",
    description: "玩家達成進度時是否在聊天欄中公告。"
  },
  show_death_messages: {
    name: "顯示死亡訊息",
    description: "是否在聊天欄中顯示玩家的死亡訊息，以及在寵物死亡時通知主人。"
  },
  spawn_mobs: {
    name: "生成生物",
    description: "生物能否自然生成。不影響使用/summon指令生成生物。"
  },
  spawn_monsters: {
    name: "生成怪物",
    description: "控制怪物是否能自然生成。"
  },
  spawn_patrols: {
    name: "生成掠奪者巡邏隊",
    description: "是否允許生成掠奪者巡邏隊。"
  },
  spawn_phantoms: {
    name: "生成夜魅",
    description: "夜晚是否允許生成夜魅。"
  },
  spawn_wandering_traders: {
    name: "生成流浪商人",
    description: "流浪商人能否自然生成。"
  },
  spawn_wardens: {
    name: "生成伏守者",
    description: "是否允許生成伏守者。"
  },
  spawner_blocks_work: {
    name: "啟用生怪磚",
    description: "生怪磚和試煉生怪磚能否生成生物。"
  },
  spectators_generate_chunks: {
    name: "允許旁觀者生成地形",
    description: "旁觀者模式下的玩家能否生成新區塊。"
  },
  spread_vines: {
    name: "藤蔓蔓延",
    description: "控制藤蔓方塊是否能隨機向相鄰的方塊蔓延。這不會影響其他類型的藤蔓方塊（例如垂泣藤及扭曲藤等）。"
  },
  tnt_explodes: {
    name: "允許 TNT 被點燃並爆炸",
    description: "TNT 被點燃後能否爆炸。"
  },
  tnt_explosion_drop_decay: {
    name: "在 TNT 的爆炸中，部分方塊不會掉落成戰利品",
    description: "在 TNT 引發的爆炸中，會遺失部分被摧毀方塊的掉落物。"
  },
  universal_anger: {
    name: "無差別憤怒",
    description: "被激怒的中立生物將攻擊附近的所有玩家，而不限於激怒它們的那位玩家。停用 forgive_dead_players 以達到最佳效果。"
  },
  water_source_conversion: {
    name: "流動水轉化成水源",
    description: "流動水在被兩個水源包圍時，會轉化成水源。"
  },

  // Before Java Edition 1.21.11.
  allowFireTicksAwayFromPlayer: {
    name: "允許火在遠離玩家處蔓延",
    description: "控制火和熔岩是否能在距離任何玩家 8 個區塊之外繼續蔓延。"
  },
  allowEnteringNetherUsingPortals: {
    name: "允許進入地獄",
    description: "實體能否透過地獄傳送門進入地獄。"
  },
  announceAdvancements: {
    name: "進度通知",
    description: "玩家達成進度時是否在聊天欄中公告。"
  },
  blockExplosionDropDecay: {
    name: "在與方塊互動的爆炸中，部分方塊不會掉落成戰利品",
    description: "在與方塊相互作用引發的爆炸中，會遺失部分被摧毀方塊的掉落物。"
  },
  commandBlockOutput: {
    name: "記錄指令方塊輸出",
    description: "指令方塊執行指令時，是否在聊天欄中通知管理員。"
  },
  commandBlocksEnabled: {
    name: "啟用指令方塊",
    description: "是否允許指令方塊執行指令。"
  },
  commandModificationBlockLimit: {
    name: "指令修改方塊數量限制",
    description: "單個指令（例如 fill 或是 clone）最多能修改的方塊數量。"
  },
  disableElytraMovementCheck: {
    name: "停用鞘翅移動檢測",
    description: "伺服器是否略過鞘翅飛行速度的檢查。"
  },
  disablePlayerMovementCheck: {
    name: "停用玩家移動檢測",
    description: "伺服器是否略過玩家移動速度的檢查。"
  },
  disableRaids: {
    name: "停用突襲",
    description: "是否禁止觸發突襲。"
  },
  doDaylightCycle: {
    name: "日夜交替",
    description: "是否讓日夜交替、月相隨時間變化。"
  },
  doEntityDrops: {
    name: "掉落實體裝備",
    description: "控制礦車（包含內容物）、物品展示框、船等的物品掉落。"
  },
  doFireTick: {
    name: "更新火焰",
    description: "火焰能否蔓延和自然熄滅。"
  },
  doImmediateRespawn: {
    name: "立即重生",
    description: "玩家死亡後是否跳過死亡介面，直接重生。"
  },
  doInsomnia: {
    name: "生成夜魅",
    description: "夜晚是否允許生成夜魅。"
  },
  doLimitedCrafting: {
    name: "需要配方才能合成",
    description: "若啟用，玩家將只能合成已解鎖的配方。"
  },
  doMobLoot: {
    name: "掉落生物戰利品",
    description: "控制生物資源掉落，包含經驗球。"
  },
  doMobSpawning: {
    name: "生成生物",
    description: "生物能否自然生成。不影響使用/summon指令生成生物。"
  },
  doPatrolSpawning: {
    name: "生成掠奪者巡邏隊",
    description: "是否允許生成掠奪者巡邏隊。"
  },
  doTileDrops: {
    name: "掉落方塊",
    description: "控制方塊資源掉落，包含經驗球。"
  },
  doTraderSpawning: {
    name: "生成流浪商人",
    description: "流浪商人能否自然生成。"
  },
  doVinesSpread: {
    name: "藤蔓蔓延",
    description: "控制藤蔓方塊是否能隨機向相鄰的方塊蔓延。這不會影響其他類型的藤蔓方塊（例如垂泣藤及扭曲藤等）。"
  },
  doWardenSpawning: {
    name: "生成伏守者",
    description: "是否允許生成伏守者。"
  },
  doWeatherCycle: {
    name: "更新天氣",
    description: "天氣能否自然變化。"
  },
  drowningDamage: {
    name: "造成溺水傷害",
    description: "玩家溺水時是否受到傷害。"
  },
  enderPearlsVanishOnDeath: {
    name: "拋出的終界珍珠在死亡時消失",
    description: "玩家拋出的終界珍珠是否在玩家死亡時消失。"
  },
  fallDamage: {
    name: "造成摔落傷害",
    description: "玩家從高處摔落時是否受到傷害。"
  },
  fireDamage: {
    name: "造成火焰傷害",
    description: "玩家是否受到火焰傷害。"
  },
  forgiveDeadPlayers: {
    name: "原諒死者",
    description: "當目標玩家在附近死亡後，被其激怒的中立生物將息怒。"
  },
  freezeDamage: {
    name: "造成冰凍傷害",
    description: "玩家是否受到冰凍傷害。"
  },
  globalSoundEvents: {
    name: "全域聲音事件",
    description: "當特定遊戲事件發生時，例如生成 Boss，聲音可以在任何地方被聽見。"
  },
  keepInventory: {
    name: "死亡後保留物品欄",
    description: "玩家死亡後是否保留物品和經驗。"
  },
  lavaSourceConversion: {
    name: "流動熔岩轉化成熔岩源",
    description: "流動熔岩在被兩個熔岩源包圍時，會轉化成熔岩源。"
  },
  locatorBar: {
    name: "啟用玩家定位條",
    description: "啟用後，畫面上會顯示指示玩家方位的定位條。"
  },
  logAdminCommands: {
    name: "記錄管理員指令",
    description: "是否將管理員執行的指令寫入伺服器日誌。"
  },
  maxCommandChainLength: {
    name: "指令連鎖大小限制",
    description: "套用於連鎖型指令方塊及函數。"
  },
  maxCommandForkCount: {
    name: "指令的上下文上限",
    description: "「execute as」等指令使用的上下文最大數量。"
  },
  maxEntityCramming: {
    name: "實體擠壓上限",
    description: "可推動的實體擠在一起時，超過此數量就會造成擠壓傷害。設為0可停用擠壓傷害。"
  },
  minecartMaxSpeed: {
    name: "礦車最大速度",
    description: "礦車在鐵軌上的最高速度（格/秒）。水下的最高速度減半。"
  },
  mobExplosionDropDecay: {
    name: "在生物的爆炸中，部分方塊不會掉落成戰利品",
    description: "在生物引發的爆炸中，會遺失部分被摧毀方塊的掉落物。"
  },
  mobGriefing: {
    name: "允許生物的破壞行為",
    description: "生物能否放置、改變或破壞方塊，以及撿拾物品。停用後村民無法撿拾食物，會影響繁殖。"
  },
  naturalRegeneration: {
    name: "自然回血",
    description: "玩家在飢餓值足夠時能否自然恢復生命值。不影響金蘋果等其他治療效果。"
  },
  playersNetherPortalCreativeDelay: {
    name: "創造模式玩家使用地獄傳送門的等待時間",
    description: "創造模式玩家使用地獄傳送門前往其他維度前，需要站在其中的等待時間（以刻為單位）。"
  },
  playersNetherPortalDefaultDelay: {
    name: "非創造模式玩家使用地獄傳送門的等待時間",
    description: "非創造模式玩家通過地獄傳送門前往其他維度前，需要站在其中的等待時間（以刻為單位）。"
  },
  playersSleepingPercentage: {
    name: "睡眠比例",
    description: "跳過夜晚所需的入睡玩家比例。設為0時只需一人入睡，超過100時無法透過睡覺跳過夜晚。"
  },
  projectilesCanBreakBlocks: {
    name: "投射物是否能破壞方塊",
    description: "投射物能否破壞歌萊花、鐘乳石和飾紋陶罐。"
  },
  randomTickSpeed: {
    name: "隨機刻速率",
    description: "每遊戲刻在每個區段內嘗試隨機刻的次數，影響植物生長和樹葉腐爛等。設為0可停用隨機刻。"
  },
  reducedDebugInfo: {
    name: "簡化除錯資訊",
    description: "限制除錯畫面的內容。"
  },
  sendCommandFeedback: {
    name: "回傳指令回饋",
    description: "玩家執行指令後是否在聊天欄中看到回饋。也影響指令方塊是否儲存輸出。"
  },
  showDeathMessages: {
    name: "顯示死亡訊息",
    description: "是否在聊天欄中顯示玩家的死亡訊息，以及在寵物死亡時通知主人。"
  },
  snowAccumulationHeight: {
    name: "積雪厚度",
    description: "降雪時，地面上的積雪最多累積至此處指定的層數。"
  },
  spawnChunkRadius: {
    name: "重生區塊半徑",
    description: "控制主世界重生點周圍持續載入的區塊範圍。設為0可停用重生區塊。"
  },
  spawnMonsters: {
    name: "生成怪物",
    description: "控制怪物是否能自然生成。"
  },
  spawnerBlocksEnabled: {
    name: "啟用生怪磚",
    description: "生怪磚和試煉生怪磚能否生成生物。"
  },
  spawnRadius: {
    name: "重生點半徑",
    description: "玩家首次進入世界或沒有個人重生點時，在世界重生點周圍生成的半徑（格）。"
  },
  spectatorsGenerateChunks: {
    name: "允許旁觀者生成地形",
    description: "旁觀者模式下的玩家能否生成新區塊。"
  },
  tntExplodes: {
    name: "允許 TNT 被點燃並爆炸",
    description: "TNT 被點燃後能否爆炸。"
  },
  tntExplosionDropDecay: {
    name: "在 TNT 的爆炸中，部分方塊不會掉落成戰利品",
    description: "在 TNT 引發的爆炸中，會遺失部分被摧毀方塊的掉落物。"
  },
  universalAnger: {
    name: "無差別憤怒",
    description: "被激怒的中立生物將攻擊附近的所有玩家，而不限於激怒它們的那位玩家。停用 forgiveDeadPlayers 以達到最佳效果。"
  },
  waterSourceConversion: {
    name: "流動水轉化成水源",
    description: "流動水在被兩個水源包圍時，會轉化成水源。"
  },
};

export default gamerulePresets;

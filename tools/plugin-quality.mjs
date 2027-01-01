export const pluginQuality = {
  "match-study": {
    "docs": [
      "docs/match-study.md"
    ],
    "tests": [
      "tests/match-study.test.js",
      "tests/match-study-recording.test.js",
      "tests/shanhe-run-stats.test.js",
      "tests/shanhe-run-recorder.test.js",
      "tests/shanhe-run-training.test.js"
    ],
    "browser": [
      "tools/browser-match-study-check.mjs"
    ]
  },
  "taoyuan": {
    "docs": [
      "docs/taoyuan.md"
    ],
    "tests": [
      "tests/taoyuan.test.js",
      "tests/taoyuan-stats.test.js",
      "tests/taoyuan-proof.test.js"
    ],
    "browser": []
  },
  "shanhe-run": {
    "docs": [
      "docs/shanhe-run.md"
    ],
    "tests": [
      "tests/core-stats-integration.test.js",
      "tests/core-stats-leadership.test.js",
      "tests/shanhe-run.test.js",
      "tests/shanhe-run-stats.test.js",
      "tests/shanhe-run-results.test.js",
      "tests/shanhe-run-recorder.test.js",
      "tests/shanhe-run-training.test.js",
      "tests/shanhe-run-movement.test.js",
      "tests/shanhe-run-rewards.test.js"
    ],
    "browser": [
      "tools/browser-shanhe-run-check.mjs",
      "tools/browser-shanhe-stats-check.mjs",
      "tools/browser-shanhe-results-check.mjs",
      "tools/browser-shanhe-training-check.mjs"
    ]
  },
  "social": {
    "docs": [
      "docs/social.md"
    ],
    "tests": [
      "tests/social-friends.test.js",
      "tests/social-chat.test.js",
      "tests/social-panel.test.js",
      "tests/social-lamps.test.js",
      "tests/social-chat-phrases.test.js"
    ],
    "browser": [
      "tools/browser-account-records-check.mjs",
      "tools/browser-social-check.mjs",
      "tools/browser-social-emoji-check.mjs",
      "tools/browser-social-menu-check.mjs",
      "tools/browser-social-lamps-check.mjs",
      "tools/browser-social-missing-check.mjs",
      "tools/browser-social-bubbles-check.mjs",
      "tools/browser-compact-wardrobe-check.mjs",
      "tools/browser-social-quick-voice-check.mjs",
      "tools/browser-social-chat-phrases-check.mjs",
      "tools/browser-social-shortcuts-check.mjs"
    ]
  },
  "player-info": {
    "docs": [
      "docs/player-info.md"
    ],
    "tests": [
      "tests/player-info.test.js",
      "tests/player-general-list.test.js",
      "tests/player-stats.test.js",
      "tests/player-lamps.test.js",
      "tests/player-manual-lamps.test.js",
      "tests/general-pools.test.js",
      "tests/player-report-evidence.test.js",
      "tests/player-reports.test.js",
      "tests/player-report-integrity.test.js",
      "tests/player-report-warnings.test.js",
      "tests/official-replay-download.test.js"
    ],
    "browser": [
      "tools/browser-player-info-check.mjs",
      "tools/browser-player-info-native-check.mjs",
      "tools/browser-player-general-list-check.mjs",
      "tools/browser-player-stats-check.mjs",
      "tools/browser-player-report-check.mjs",
      "tools/browser-player-lamps-check.mjs",
      "tools/browser-player-settings-check.mjs",
      "tools/browser-general-pools-check.mjs"
    ]
  },
  "card-styles-extra": {
    "docs": [
      "docs/card-styles.md",
      "docs/yjcm-cards.md",
      "docs/dafeiyu-cards.md",
      "docs/golden-cards.md"
    ],
    "tests": [
      "tests/card-styles.test.js",
      "tests/card-atlas.test.js",
      "tests/dafeiyu-cards.test.js",
      "tests/golden-cards.test.js"
    ],
    "browser": [
      "tools/browser-card-styles-check.mjs",
      "tools/browser-yjcm-cards-check.mjs",
      "tools/browser-card-dafeiyu-check.mjs",
      "tools/browser-golden-cards-check.mjs"
    ]
  },
  "backgrounds": {
    "docs": [
      "docs/backgrounds.md"
    ],
    "tests": [
      "tests/backgrounds.test.js",
      "tests/backgrounds-ui.test.js",
      "tests/backgrounds-performance.test.js"
    ],
    "browser": [
      "tools/browser-backgrounds-check.mjs",
      "tools/browser-background-history-check.mjs",
      "tools/browser-compact-wardrobe-check.mjs"
    ]
  },
  "cards": {
    "docs": [
      "src/plugins/cards/覆盖说明.md"
    ],
    "tests": [
      "tests/merged-plugins.test.js",
      "tests/cards-model.test.js",
      "tests/cards-ui.test.js",
      "tests/card-skill-counts.test.js",
      "tests/cards-skill-pile.test.js",
      "tests/hand-groups.test.js",
      "tests/cards-legacy-core.test.js",
      "tests/cards-legacy-reveals.test.js",
      "tests/cards-legacy-moves.test.js",
      "tests/cards-legacy-moves-integration.test.js",
      "tests/cards-skill-hints.test.js"
    ],
    "browser": [
      "tools/browser-selected-hosts.mjs",
      "tools/browser-card-native-check.mjs",
      "tools/browser-card-seat-check.mjs",
      "tools/browser-card-guide-check.mjs",
      "tools/browser-hand-sort-order-check.mjs",
      "tools/browser-card-skill-pile-check.mjs",
      "tools/browser-hand-groups-check.mjs",
      "tools/browser-card-legacy-check.mjs"
    ]
  },
  "play-assist": {
    "docs": [
      "docs/play-assist.md"
    ],
    "tests": [
      "tests/play-assist-runtime.test.js",
      "tests/peixiu.test.js",
      "tests/peixiu-trace.test.js",
      "tests/peixiu-cities.test.js",
      "tests/peixiu-forecast.test.js",
      "tests/peixiu-guide.test.js",
      "tests/play-assist-peixiu-plays.test.js",
      "tests/play-assist-peixiu-fuzz.test.js",
      "tests/play-assist-xushao.test.js",
      "tests/play-assist-sunhanhua.test.js",
      "tests/play-assist-wangmingshan.test.js"
    ],
    "browser": [
      "tools/browser-play-assist-check.mjs",
      "tools/browser-play-assist-native-check.mjs",
      "tools/browser-play-assist-expansion-check.mjs",
      "tools/browser-play-assist-generals-check.mjs",
      "tools/browser-peixiu-check.mjs",
      "tools/browser-play-assist-xushao-check.mjs",
      "tools/browser-play-assist-sunhanhua-check.mjs",
      "tools/browser-play-assist-wangmingshan-check.mjs"
    ]
  },
  "daily-rewards": {
    "docs": [
      "docs/daily-rewards.md",
      "docs/兑换码服务.md",
      "docs/redeem-server.md"
    ],
    "tests": [
      "tests/daily-rewards.test.js",
      "tests/daily-quests.test.js",
      "tests/daily-quest-audit.test.js",
      "tests/daily-choices.test.js",
      "tests/daily-exclusions.test.js",
      "tests/daily-mail-claims.test.js",
      "tests/daily-mail-rewards.test.js",
      "tests/daily-activities.test.js",
      "tests/daily-activity-audit.test.js",
      "tests/daily-tavern.test.js",
      "tests/daily-privilege-military.test.js",
      "tests/daily-military-popup.test.js",
      "tests/daily-salary-login-drum.test.js",
      "tests/daily-welfare.test.js",
      "tests/daily-welfare-audit.test.js",
      "tests/daily-free-welfare.test.js",
      "tests/daily-free-flip.test.js",
      "tests/daily-exchange.test.js",
      "tests/daily-code-sources.test.js",
      "tests/daily-codes.test.js",
      "tests/redeem-direct.test.js",
      "tests/native-game-actions.test.js",
      "tests/config-data.test.js"
    ],
    "browser": [
      "tools/browser-daily-exchange-check.mjs",
      "tools/browser-reward-issues-check.mjs",
      "tools/browser-free-gift-check.mjs",
      "tools/browser-reward-clipboard-check.mjs",
      "tools/browser-redeem-direct-check.mjs"
    ]
  },
  "seckill": {
    "docs": [
      "docs/seckill.md"
    ],
    "tests": [
      "tests/seckill.test.js",
      "tests/seckill-native.test.js"
    ],
    "browser": [
      "tools/browser-seckill-check.mjs"
    ]
  },
  "gaizhu": {
    "docs": [
      "docs/gaizhu.md"
    ],
    "tests": [
      "tests/gaizhu.test.js",
      "tests/gaizhu-assistant.test.js",
      "tests/gaizhu-guards.test.js",
      "tests/gaizhu-client-flow.test.js"
    ],
    "browser": [
      "tools/browser-gaizhu-check.mjs"
    ]
  },
  "effects": {
    "docs": [
      "docs/effects.md"
    ],
    "tests": [
      "tests/effects.test.js",
      "tests/effects-chain.test.js",
      "tests/effects-skin.test.js",
      "tests/effects-draw.test.js"
    ],
    "browser": [
      "tools/effects-render-check.mjs",
      "tools/browser-effects-battle-check.mjs",
      "tools/browser-effects-draw-check.mjs"
    ]
  },
  "skins": {
    "docs": [
      "docs/skins.md"
    ],
    "tests": [
      "tests/skins-show.test.js",
      "tests/skins.test.js",
      "tests/skins-native-model.test.js",
      "tests/mobile-cloud.test.js",
      "tests/mobile-skin-names.test.js",
      "tests/mobile-config-bootstrap.test.js",
      "tests/mobile-config-data.test.js",
      "tests/mobile-config-rebuild.test.js",
      "tests/skins-seat-frame.test.js",
      "tests/mobile-overhang.test.js",
      "tests/skins-battle-effect.test.js",
      "tests/skins-art-registration.test.js",
      "tests/mobile-animation-formats.test.js",
      "tests/mobile-atlas-regions.test.js",
      "tests/mobile-seat-coverage.test.js",
      "tests/mobile-static-framing.test.js",
      "tests/skins-mobile-effects.test.js",
      "tests/mobile-next-static.test.js",
      "tests/mobile-next-subject.test.js",
      "tests/mobile-wide-recovery.test.js",
      "tests/mobile-wallpaper-edges.test.js",
      "tests/mobile-effect-framing.test.js",
      "tests/mobile-exit-framing.test.js",
      "tests/mobile-independent-preview.test.js",
      "tests/mobile-seat-edge.test.js",
      "tests/mobile-seat-atlas.test.js",
      "tests/mobile-seat-atlas-guards.test.js",
      "tests/skins-picker-performance.test.js",
      "tests/skins-runtime-performance.test.js",
      "tests/skins-motion-performance.test.js",
      "tests/upcoming-skins.test.js",
      "tests/skins-upcoming-art.test.js",
      "tests/skins-upcoming-download.test.js",
      "tests/skins-upcoming-voice.test.js",
      "tests/skins-upcoming-battle.test.js",
      "tests/skins-upcoming-detail.test.js",
      "tests/skins-native-search.test.js",
      "tests/skins-upcoming-tab.test.js",
      "tests/skins-upcoming-motion.test.js",
      "tests/skins-upcoming-seat-motion.test.js"
    ],
    "browser": [
      "tools/browser-local-show-check.mjs",
      "tools/browser-skins-native-check.mjs",
      "tools/browser-skin-frame-check.mjs",
      "tools/browser-yjcm-skin-effects-check.mjs",
      "tools/browser-mobile-skin-bridge-check.mjs",
      "tools/browser-mobile-motion-check.mjs",
      "tools/browser-mobile-seat-layout-check.mjs",
      "tools/browser-skin-picker-viewport-check.mjs"
    ]
  },
  "poker-lobby": {
    "docs": [
      "docs/poker-lobby.md"
    ],
    "tests": [
      "tests/poker-lobby.test.js",
      "tests/poker-lobby-native.test.js",
      "tests/poker-lobby-activity.test.js",
      "tests/poker-lobby-streak.test.js",
      "tests/poker-replay.test.js",
      "tests/poker-interactions.test.js",
      "tests/poker-play-audio.test.js",
      "tests/poker-live-table.test.js",
      "tests/poker-live-transport.test.js",
      "tests/poker-live-skill-actions.test.js",
      "tests/poker-forced-match.test.js",
      "tests/poker-auto-trustee.test.js",
      "tests/poker-model.test.js",
      "tests/poker-model-autoplay.test.js",
      "tests/poker-training.test.js",
      "tests/poker-local-connection.test.js",
      "tests/poker-local-advisor.test.js"
    ],
    "browser": []
  },
  "stargazing": {
    "docs": [
      "docs/stargazing.md"
    ],
    "tests": [
      "tests/stargazing.test.js",
      "tests/mobile-skin-bridge.test.js"
    ],
    "browser": [
      "tools/browser-stargazing-check.mjs",
      "tools/browser-mobile-skin-bridge-check.mjs"
    ]
  },
  "shanhetu": {
    "docs": [
      "docs/shanhetu-placement-v2.md",
      "docs/shanhetu-background.md"
    ],
    "tests": [
      "tests/shanhetu.test.js",
      "tests/shanhetu-shop-button.test.js",
      "tests/shanhetu-placement-v2.test.js",
      "tests/shanhetu-extra.test.js",
      "tests/shanhetu-background.test.js",
      "tests/shanhetu-talent.test.js"
    ],
    "browser": [
      "tools/browser-shanhetu-placement-v2-check.mjs",
      "tools/browser-shanhetu-extra-check.mjs",
      "tools/browser-shanhetu-background-check.mjs",
      "tools/browser-shanhetu-live-background-check.mjs",
      "tools/browser-shanhetu-first-move-check.mjs",
      "tools/browser-shanhetu-talent-check.mjs",
      "tools/browser-shanhetu-settlement-check.mjs",
      "tools/browser-shanhetu-ending-check.mjs"
    ]
  },
  "baisheng": {
    "docs": [
      "docs/info-plugins.md"
    ],
    "tests": [
      "tests/info-plugins.test.js",
      "tests/baisheng-export.test.js"
    ],
    "browser": [
      "tools/browser-info-check.mjs"
    ]
  },
  "appearances": {
    "docs": [
      "docs/info-plugins.md"
    ],
    "tests": [
      "tests/ledger-workbook.test.js",
      "tests/ledger-local-data.test.js",
      "tests/ledger-preview-query.test.js",
      "tests/merged-plugins.test.js",
      "tests/info-plugins.test.js",
      "tests/appearance-mode-evidence.test.js",
      "tests/appearance-history.test.js",
      "tests/appearance-sync.test.js"
    ],
    "browser": [
      "tools/browser-record-panels-check.mjs",
      "tools/browser-selected-hosts.mjs",
      "tools/browser-account-records-check.mjs",
      "tools/browser-info-check.mjs"
    ]
  },
  "ledger": {
    "docs": [
      "docs/ledger.md",
      "docs/wish-progress.md"
    ],
    "tests": [
      "tests/ledger-workbook.test.js",
      "tests/ledger-local-data.test.js",
      "tests/ledger-preview-query.test.js",
      "tests/merged-plugins.test.js",
      "tests/info-plugins.test.js",
      "tests/ledger.test.js",
      "tests/ledger-wish-progress.test.js",
      "tests/ledger-bag.test.js",
      "tests/ledger-sync.test.js"
    ],
    "browser": [
      "tools/browser-record-panels-check.mjs",
      "tools/browser-selected-hosts.mjs",
      "tools/browser-account-records-check.mjs",
      "tools/browser-ledger-check.mjs",
      "tools/browser-ledger-bag-check.mjs",
      "tools/browser-ledger-knot-check.mjs",
      "tools/browser-wish-progress-check.mjs",
      "tools/browser-ledger-sync-check.mjs",
      "tools/microclient-ledger-alert-check.mjs"
    ]
  },
  "recharge": {
    "docs": [
      "docs/recharge.md"
    ],
    "tests": [
      "tests/recharge.test.js"
    ],
    "browser": [
      "tools/browser-recharge-check.mjs"
    ]
  },
  "studio": {
    "docs": [
      "docs/studio-plugin.md"
    ],
    "tests": [
      "tests/studio-plugin.test.js",
      "tests/studio-arrange.test.js",
      "tests/studio-assets.test.js"
    ],
    "browser": [
      "tools/browser-studio-plugin-check.mjs"
    ]
  },
  "themes-flow": {
    "docs": [
      "docs/themes.md"
    ],
    "tests": [
      "tests/themes-flow-dynamic.test.js",
      "tests/themes-flow.test.js"
    ],
    "browser": [
      "tools/browser-selected-hosts.mjs",
      "tools/browser-themes-flow-check.mjs"
    ]
  }
};

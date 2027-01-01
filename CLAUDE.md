# learning-app-kit（学級ポータルの共通部品）

このリポジトリが、学級ポータルの**正本**です。ここを直すと、kit を上げたすべてのアプリに届きます。

- `src/` … 記録の送信（sync）・カタログ（catalog）・実力の階段（trial）・画面部品（react）・枠の共通部分（app）
- `platform/` … アプリに配るもの
  - `CLAUDE.common.md` … 全リポジトリの CLAUDE.md に入る共通ルール（下の段と同じ文）
  - `families/<種類>/files/` … 種類ごとの共通ファイルの正しい版（math＝算数、kokugo＝国語の読解）
  - `manifest.json` … 種類ごとの共通ファイルの一覧
- `bin/platform.mjs` … アプリで `npx learning-app-kit-platform init | check | fix | watch | update` として動く点検の道具

**直したら**: `npm run check`（build と test）→ PR → マージ → 各アプリで kit をマージ後のSHAに上げる →
`npx learning-app-kit-platform fix` → 各アプリの `npm run check`。`dist/` もコミットする（アプリは dist を使う）。
共通ルールの文（`platform/CLAUDE.common.md`）を変えたら、このファイルの下の段も同じ文にそろえる。
各アプリの CI が週1回 `learning-app-kit-platform update` で kit を最新に上げ、`npm run check` が通れば main に自動で反映する（通らなければ反映せずメール）。
`templates/workflows/check.yml` も共通ファイルとして全アプリに配られる（`fix` で入る）。

**単元の開け閉め（2026-10-26〜）**: 先生が PRISM の SOL タブで学級ごとに開く。`JoinGate` の中の `AppAccessGate` が、名乗った子の学級で閉じているアプリを止める（サーバの `app_open_for`、アプリは `apps.url` の origin で見分ける）。
**新しく `apps` に足した単元は閉じて始まる**（`apps.default_open` の既定は false）。全学級で開いて始めたいときだけ `default_open = true` にする。

**体験版とログイン必須（2026-11-07〜）**: SOL の体験の入口（`https://class-portal-kids.vercel.app/#trial`）から開いたタブは、URL の `#trial` で体験中になる（`sync/trialMode.ts`。タブの中だけ覚える）。
体験中は `getStudent()` が null（名乗っていない扱い）・答えを送らない（`trial_hit` で回数だけ）・使える画面は PRISM の管理タブの設定（`trialAllows`・`TrialLock`。項目の一覧は `sync/trialFeatures.ts`）。
普通のリンクは、PRISM の「ログイン必須」スイッチ（`portal_settings.require_join`）を入れると JoinGate が名乗るまで閉じられない入力画面を出す（はじめは切）。設定はサーバの `portal_app_config`（origin で見分ける）。

**子どもの画面の部品の大きさ（2026-12-14〜。0.46.0）**: 押せるものは 44×44px 以上・文字は 12px 以上（WCAG 2.2 2.5.8。`src/react/` の JoinGate・JoinChip・JoinSettingsRow・UnlockPrompt・PlayModeGate・AppAccessGate・TrialGate・TrialScreen・FractionPad・ScratchPad のボタン・入力）。新しい部品も同じにする。ボタンの字は `white-space: nowrap`（スマホ幅 390px で「もどる」「おわる」が折れない）。体験版の帯 `TrialBanner` の外の要素は `className="lak-trial-banner"`・`data-lak="trial-banner"`（アプリが CSS で位置を変えるときの目印。インラインの位置は `!important` でないと上書きできない）。筆算のマス（`ScratchPad` の 34×40）は 数字を書く格子なので 大きさは そのまま。
**skill_state の送信は「前に送れた中身と同じ行を送らない」**（2026-12-14〜。`sync/skillSent.ts`。`push.ts` の `pushSkillState`・`storage.ts` の `createSyncedStorage` の両方）：行ごとのハッシュを localStorage `lak_ss_sent_<app>`（名乗りの studentId つき）に覚え、**送れたとき（HTTP ok）だけ**更新する。名乗りが変わったら（`subscribeStudent`・studentId のちがい）ぜんぶ送りなおす。サーバの形・引数（`sync_skill_state` の `p_rows` が減るだけ）は変えない。サーバの `skill_state.updated_at` は「中身が変わった行だけ」動くようになる（前は送るたび全行が動いた。PRISM の `docs/DATA.md`）。

**開け閉めの読み取りは「読めないときは閉じる」（2026-12-10〜。`sync/openCache.ts`）**: 単元の鍵（`fetchClosedApps`・`checkAppOpen`・`AppAccessGate`）・モードの鍵（`fetchSanmonModes`。平日モード・番号ごとの停止を含む）・ポータルの設定（`loadPortalConfig`。体験の項目）・体験に出すアプリ（`fetchTrialApps`）は、読めたら学級・番号ごとに端末へ覚え（日本時間で日付が変わるまで有効・60秒（モードは30秒）は通信しない・失敗は5秒→最大2分で間をのばす）、読めないときは**きょうの覚え、無ければ閉じる**（`unknown`・`null`・`_unavailable`）。「読めなければ開く」に戻さない。名乗っていない子（おためし・デモ）は開け閉めを読まないので今までどおり。平日モードの時刻は覚えた `active` を信じず端末の時計でやりなおす（`offlineModes`）。
**学級コードで名乗った端末では、体験（`#trial`）にならない**（2026-12-10〜。`isTrial()` は `lak_student_v1` が localStorage にあれば false。止めたことは `trialBlockedByStudent()` で分かる。SOL の体験の入口はそれで「この たんまつでは たいけんは つかえないよ」を出す）。体験の URL から名乗りをやり直して鍵・記録の送信を回避させないため。

**わすれかけ（2026-12-14〜。`sync/dueCache.ts`・`react/useDueSkills`・`ForgettingChip`）**: `loadDueSkills(config, studentId)` が `my_skill_state` を読み、期限が来た項目を `kind`（熟達ずみ＝`forgetting`／まだ＝`weak`）つきで返す。**30分（±20%）は通信しない**・日本時間で日付が変わったら読みなおす・失敗は 5秒→最大10分の間・同時は1本・名乗っていない／体験中は通信 0 件・読めないときは覚え（無ければ空＋`ok:false`）。ゲームは `dueForApps` で自分が出せる単元だけにしぼる。固定の `setInterval` を足さない（画面は開いたときと visibilitychange だけで呼ぶ）。
**学級の協力目標（2026-12-14〜。`sync/classGoal.ts`・`react/useClassWeekGoal`・`ClassGoalMeter`）**: サーバの `my_class_week_goal` が返す学級の合計と人数だけで、目標＝**1人あたり週150問（まちがえずに。`CLASS_WEEK_GOAL_PER_MEMBER`）× 人数**。10分は通信しない・週（日本時間の月曜はじまり）がかわったら覚えを捨てる・個人の数・順位は出さない（返さない）。

**いちど ひらいた 町（区画・マップ）は 3つの ゲームで 1つの 一覧を 読む（2026-12-15〜。0.48.0。`sanmon/openedTowns.ts`）**: 表 `sanmon_town_open`（足すだけ）の 一覧を `loadOpenedTowns(config, studentId)` で 軽く 読む（サーバの `sanmon_town_open_list`。`sanmon_status` の 重い 計算を しない）。openCache の きまり（きょうの 覚え・60秒は 通信しない・失敗は 5秒→最大2分・8秒で 打ち切り）で、**読めないときは 端末の 覚え（`lak_opened_towns_v1`。子ども別・足すだけ・日づけで 消えない）、それも 無ければ 空＝4つの 条件で 決める**。ひらいた 町は 通信障害で 閉じない。`markOpenedTowns` は ゲームが「ひらいた」と 分かった 町を、サーバが まだ 知らない ものだけ `sanmon_town_open_mark` で あずける（同じ町は 二度 送らない・失敗は 間を のばす）。名乗っていない 子は 呼ばない（通信 0 件）。先生が 閉じた 単元は これまでどおり 閉じる（呼ぶ側が 先に 見る）。アプリは 新しい 関数が 無い kit でも 動く 形で 今の 判定に OR で 足す。
**CAT-WARS（2026-11-16〜）**: モードの鍵 `catwars`（`SANMON_MODES`。平日モード・番号ごとの停止も同じしくみ）は **書いていなければ閉じている**（`SANMON_MODES_DEFAULT_CLOSED`・`isModeOpen`。サーバの `_sanmon_effective_modes` も false を返す）。ほかの鍵は今までどおり「書いていなければ開く」。
カタログ `catwars`（教科「ゲーム」・url は `apps.url` と同じ。2026-11-16 CW-5c〜）は `scripts/gen-catwars-catalog.ts` で作る（単元アプリのカタログを変えたら作り直す）。セーブは `loadCatwarsSave`／`saveCatwarsSave`。バトル1回の数は `sanmonBattleCost`。
体験版の項目は `TRIAL_FEATURE_SETS.catwars`（出撃・ネコ部隊・あつめる）。`JoinGate` の `playMode={false}` で SOLO/DUO を出さない（CAT-WARS が使う。既定は true）。

**SANMON の読みは2種類（2026-12-29〜。0.51.0）**：`fetchSanmonStatus(config, id, { prev, lite: true })` は スタミナと町だけの軽い読み（`sanmon_status_lite`。apps は `prev` のまま。関数が無いサーバ＝404 は そのページで `sanmon_status` に落ちる）。引数なしは今までどおり全部の読み。サーバが古い保存のまま返したとき `status.stale`（サーバは PRISM の `supabase/sql/2026-12-29-sanmon-status-tiers.sql`）。

**1台を何人かで使うとき、記録は子どもごとに分ける（2027-01-01〜。0.55.0。`sync/owner.ts`）**：前は 番号を A→B に変えると A の端末の記録が ぜんぶ B の名前で送りなおされた。いまは 場所（slot）で分ける：いままでの場所＝はじめに名乗った子・2人目からは 名前の後ろに `__u1`…（**端末の番号＝device_key も別**。`skill_state` の鍵に 子が入っていないため）。前からある記録は 動かさない・消さない。
ページは 開いたときの子のもの（`pageOwner`）。ほかの子に変わったら 前の子のまま送りきって 画面を読みなおす。名乗る前の分は はじめて名乗った子へ（今までどおり）。**アプリは 子どもの記録を localStorage に直接置かない**：zustand は `createSyncedStorage`、ほかは `studentStorage`（国語の読解）。セーブを丸ごと入れかえるゲームは `currentStudentSlot()` で しまい場所を分け、`createSyncedStorage({ keysByApp: true })`。**番号を打ちまちがえて 直したとき、まちがえた番号で解いた分は 新しい番号に うつらない**。

**体験版の札（2027-01-01〜。0.54.0）**：`TrialBanner` は 左下の小さな札「たいけんばん」だけ。押すと 説明（`TRIAL_RECORD_NOTE`）と「たいけんを おわる」。**「きろくは のこらない」と書かない**：体験中も 記録は端末の localStorage に残り、体験のあいだは送らないだけ。**体験中の記録は 別の場所にしまう**（`trialScopedKey`＝名前の後ろに `__taiken`。`createSyncedStorage` と 実力の階段の `keyOf` が使う）：前は 同じ場所に書いていたので、同じ端末で あとから名乗ると 体験の分も その子の記録として送られていた。体験中は 送る予定も「どこまで送れたか」の印も 入れない。端末に記録を持つ部品を kit に足すときは 必ず `trialScopedKey` を通す。アプリが自分で localStorage に書く記録（SANMON・CAT-WARS・ムシカードバトル）は 各アプリが分けている。

<!-- platform:begin（learning-app-kit が配る。手で書きかえない。直すときは kit の platform/CLAUDE.common.md） -->
**CAT-WARS のモードは8つに分かれた（2026-12-23〜。0.49.0）**：`CATWARS_MODES`（`cw_*`。同時対戦 `cw_versus` だけ書いていなければ閉じる）。平日モードは `_catwars_hours`・番号の停止は `_catwars_student_lock` で、SANMON の `_school_hours`・`_student_lock` と別。全体の鍵 `catwars` が閉じていれば `cw_*` もぜんぶ閉じる。判定・文は `isModeOpen`・`modeLockMessage` を通す（どちらの平日モードを見るかは kit が決める）。

**KOKUGO-CRAFT（国語のゲーム。app_id `kokugo-craft`。2026-12-29〜。0.52.0）**：モードは `KOKUGO_MODES`（`kc_world` せかい・`kc_book` ことばの本。書いていなければ開く。アプリ全体は `apps.default_open=false` で閉じて始まる）。平日モードで閉じるのは `kc_world` だけ（`_kokugo_hours`）・番号の停止は `_kokugo_student_lock`。子ども用の通信と単元の名前は `learning-app-kit/kokugo`（`KOKUGO_UNITS` はアプリの `src/core/units.ts` と同じ。単元を足すときは両方）。記録は `learning_event`・`skill_state` に送らない（`kokugo_sync` で端末の日ごとの合計を置きかえる）。体験の項目は `TRIAL_FEATURE_SETS['kokugo-craft']`（`'kokugo'` は本文のある国語の単元で別）。表・関数は PRISM の `supabase/sql/2026-12-29-kokugo-craft.sql`。
項目の名前の一覧（`KOKUGO_ITEM_NAMES`・`kokugoItemName`。先生の画面用）の `src/kokugo/itemNames.ts` は手で直さない。アプリの項目を足した・名前を変えたら `npx tsx scripts/gen-kokugo-items.ts > src/kokugo/itemNames.ts`（`../kokugo-craft` を読む）で作り直し、テストの件数もそろえる。

**SANMON の町のスタミナ（2026-11-09〜）**: 単元アプリの正解でたまる分は、その町の「町のスタミナ」（50まで。`SANMON_RULES.townCap`）。がんばりボーナスは「共通スタミナ」（100まで。`SanmonStatus.stamina`）。
`fetchSanmonStatus` の `towns`（町の key → その町で使える分）、`staminaForTown`・`sanmonTownKeyOf`。ぼうけんは `spendStamina` の reason に「@町の key」を付けると、サーバが 町 → 共通 の順に使う。数え方はサーバの `_sanmon_pools`（SANMON の `supabase-sql/2026-11-09-sanmon-town-stamina.sql`）。

**学習記録の送信は まとめ送り（2026-12-29〜。0.53.0。`sync/batch.ts`）**: `createSyncedStorage`・`createPusher` は **最初の未送信の書きこみから約30秒（±20%）**で1回送る（待ちは のばさない。起動時・名乗りの直後は3秒。`debounceMs`・`wait` を明示したら前の動き）。画面を隠すときは keepalive つきで すぐ送る。「書いた直後に サーバに届いている」前提の処理を作らない：最新の記録が要る読みは `flushPendingSync()` を先に待つ（`fetchSanmonStatus`・`fetchMyProgress` は中で待つ。アプリが じかに呼ぶ `sanmon_dojo_today` などは アプリで待つ）。`spendStamina` は「たりない」と言われたときだけ、たまった分を送って1回やりなおす（ふだんの出撃は待たせない。0.53.1）。解く画面を閉じたら `flushPendingSync()` を呼ぶ。無料枠の CPU を守るため、3秒の送りに戻さない。

## 学級ポータル共通のルール（learning-app-kit が配る。ここは手で書きかえない）

このリポジトリは、複数のアプリがつながった1つの仕組み（学級ポータル）の一部です。
1つのアプリだけを見て直すと、ほかのアプリ・先生用画面（PRISM）・データベースとずれます。

- **構成**: `learning-app-kit`（共通部品・記録の送信・カタログ・実力の階段）／単元アプリ（算数・国語）／
  `class-portal-teacher`（PRISM・先生用）／`class-portal-kids`（子ども用ハブ）／Supabase `gakkyu-portal`／
  `onokomachi-master-DB`（知識集）。
- **始めと終わり**: 作業の前に kb スキルで関係する知見を引く。直したこと・分かったことは最後に kb save で残す。
- **作業の分けかた**: 計画・点検・判断・PR とマージは Opus、実装は Sonnet（effort high）のサブエージェント、読むだけの調査・要約・機械的な作業は Haiku に分ける（kb の `decisions/three-model-orchestration-opus-sonnet-haiku.md`）。
- **共通ファイルは、このリポジトリで直さない。** どれが共通ファイルかは `npm run platform` が教える。
  直すときは learning-app-kit の `platform/families/<種類>/files/` を直して kit の版を上げ、
  各アプリで kit を上げてから `npx learning-app-kit-platform fix` で配る（1つのアプリだけ直すと、直しが届かない）。
- **記録の名前（skillId）はカタログの skill_id と同じ文字列にする。** レベルIDがすでに `compare-basic` なら、
  前に何かを足さない。問題・レベルを足したり名前を変えたりしたら、カタログを作り直して kit に入れる（portal-connect スキル）。
- **送る記録の形・データベースの表・PRISM の画面に関わる変更**は、関係するリポジトリを全部つないだセッションで行う。
  単体のセッションで気づいたら、直さずに PR とユーザーへの報告に「全体セッションで直すこと」として書く。
- **1人ぶんの記録（`learning_event`）を毎回ぜんぶ読む作りにしない。** 集計ずみの表（`learning_daily`・`skill_state` など）か、保存した結果を読む。
  サーバの関数・view・アプリを足したら、1人ぶんを読む量を測る（portal-connect スキルの Step 5）。読みすぎるとメモリ不足で全アプリが止まる（kb の `bugs/supabase-free-tier-memory-thrash-scattered-rows.md`）。
- **読む・送る・計算する量を、使う人と場面で段に分ける。** 子どもの画面は軽い値（スタミナ・回数）だけ、くわしい中身は先生の画面だけが読む。
  対戦・部屋づくりなど授業中に集中する操作で、セーブを丸ごと送らない・サーバで読まない（要る数項目だけ渡す）。
  重い計算は変わった子だけ・間をあけ、見る人が来たときにその場で直す。子どもの操作は通信の返事を待たせない（kb の `patterns/tiered-reads-light-for-kids-deep-for-teacher.md`）。
- **学習の記録は kit が約30秒ごとにまとめて送る。** 3秒に戻さない。答えた直後にサーバの値を読む・使う所（スタミナ・きょうの分・出撃）を足すときは、
  先に `flushPendingSync()` を待つ。解く画面を閉じたときも呼ぶ（kb の `patterns/portal-traffic-saving-map-kit-rules.md`）。
- **kit はコミットのSHAで固定している。** 上げるときは `npx learning-app-kit-platform update` → `npm run check`。
- **新しいアプリは、作りはじめに `npx learning-app-kit-platform init <種類>`**（math / kokugo / portal / standalone）。
  CLAUDE.md・共通ファイル・CI・build 前の点検がそろう。そのあと CLAUDE.md の上の段にアプリだけのことを書く。
- 子どもの氏名は扱わない（出席番号だけ）。APIキー・トークン・パスワードはファイルにも知識集にも書かない。
- **終わる前に `npm run check` を通す**（このルールの点検 `npm run platform` も入っている）。
- PR の本文に「ほかのアプリ・PRISM・データベースへの影響」を1行書く（無ければ「なし」）。
- 毎週月曜の朝、各アプリの CI が kit を最新に上げ、`npm run check` が通れば main に自動で反映する（Vercel が本番に出す。持ち主の操作は要らない）。
  失敗のメールが来たら（kit の変更でアプリが通らない／CI の設定が変わる更新）、全体セッションで直す。
  kit の変更は、全アプリに月曜の朝いっせいに届く。kit の PR では「ほかのアプリへの影響」を必ず書く。
- Vercel の build の前にもこの点検が走る（`prebuild`）。ずれたままでは本番に出ない。
<!-- platform:end -->

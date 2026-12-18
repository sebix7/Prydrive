# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## [0.12.2](https://github.com/sebix7/Prydrive/compare/v0.12.1...v0.12.2) (2026-12-18)


### Features

* **explorer:** show inline item sizes in explorer rows ([98b1c96](https://github.com/sebix7/Prydrive/commit/98b1c96a65dff7c97c40bb6d30bbaf09e3c52329))

## [0.12.1](https://github.com/sebix7/Prydrive/compare/v0.12.0...v0.12.1) (2026-12-17)


### Features

* **downloads:** add session download history and clear action ([5e9cf2e](https://github.com/sebix7/Prydrive/commit/5e9cf2e523a3816299d38bd415644b51809e2f71))
* **downloads:** hide the transfer widget when the queue empties ([6766037](https://github.com/sebix7/Prydrive/commit/67660373775cdc2725e34586a8daaee0c56b850b))


### Bug Fixes

* **downloads:** pin clear history to its activation snapshot ([68b9bb1](https://github.com/sebix7/Prydrive/commit/68b9bb1dca9933315b23848ca2746b544e49c9b1))
* **downloads:** start a retried transfer after queued work ([55972fa](https://github.com/sebix7/Prydrive/commit/55972fa04bf03fc7ff37d3dfdba693a33e6cb4a2))


### Tests

* **downloads:** prove dialog semantics and rendered surfaces ([c6a9f63](https://github.com/sebix7/Prydrive/commit/c6a9f6315139409617fa4eefd828218f8310d170))
* **downloads:** retry temp dir cleanup while streams close ([e0395e1](https://github.com/sebix7/Prydrive/commit/e0395e1d96c265d94a3c47482dc695268f8b2402))

## [0.12.0](https://github.com/sebix7/Prydrive/compare/v0.11.3...v0.12.0) (2026-12-14)


### Documentation

* **memory:** record pnpm argument separator pitfall ([0691bd7](https://github.com/sebix7/Prydrive/commit/0691bd77a743d719bbcf03e57668b2593797460d))


### Tests

* **auth:** cover drive notice, quota states, and waiting modal ([4f6ab68](https://github.com/sebix7/Prydrive/commit/4f6ab685663972e2f60a20a41c4aeed7f9f3e5bd))
* **auth:** cover email, language, timeout, retry, and timing ([73491b3](https://github.com/sebix7/Prydrive/commit/73491b3d375291a5c22372dec89e67d19a648896))
* **auth:** verify pre-sign-in admission and response timing ([da5c67e](https://github.com/sebix7/Prydrive/commit/da5c67eb7dbf569dd2e48cf6cf10df7a73b56829))

## [0.11.3](https://github.com/sebix7/Prydrive/compare/v0.11.2...v0.11.3) (2026-12-12)


### Features

* **auth:** verify granted drive scope at sign-in and restore ([d636a56](https://github.com/sebix7/Prydrive/commit/d636a5617aa3b283895ad521f75472bc4f46572e))

## [0.11.2](https://github.com/sebix7/Prydrive/compare/v0.11.1...v0.11.2) (2026-12-06)


### Documentation

* **readme:** add repository readme with enforced documentation rules ([2a30b6b](https://github.com/sebix7/Prydrive/commit/2a30b6b62dbeb3eef20fbc2ea0cf0ea8b755b745))
* **readme:** center header and move date to the end ([5f70eba](https://github.com/sebix7/Prydrive/commit/5f70ebaa6b47628d491761f27d17dc6b8e7873d5))

## [0.11.1](https://github.com/sebix7/Prydrive/compare/v0.11.0...v0.11.1) (2026-12-06)


### Features

* **download:** add close-window confirmation for in-flight downloads ([7babd75](https://github.com/sebix7/Prydrive/commit/7babd75dc32b9a3514edc3323b6454133924cd5b))
* **download:** cancel downloads on disconnect and fix dark hover text ([ad0b5ee](https://github.com/sebix7/Prydrive/commit/ad0b5eeb7096859176ef550d0ee97d7c4fe0eef4))
* **download:** clarify queued impact in download settings modal ([cc5d650](https://github.com/sebix7/Prydrive/commit/cc5d650a46734d34fafd09b23bc473e763d53ea8))
* **download:** deduplicate queued items and prevent disk overwrites ([e8e28cd](https://github.com/sebix7/Prydrive/commit/e8e28cd0555e94dba2c1de4e573dbe1822f49131))
* **download:** monitor in-flight downloads for remote deletion ([1ff72c0](https://github.com/sebix7/Prydrive/commit/1ff72c09ef3b812d0befd14466a9d9c268ba7547))
* **download:** retarget queued transfers when folder changes ([f010dab](https://github.com/sebix7/Prydrive/commit/f010dab3bc3c7c5124b24a8f9c9a90b9584b9718))

## [0.11.0](https://github.com/sebix7/Prydrive/compare/v0.10.0...v0.11.0) (2026-11-24)


### Features

* **download:** add download queue modal and folder settings dialog ([384cd7f](https://github.com/sebix7/Prydrive/commit/384cd7f88e9fbaa16cc29ab202707fa2ff6082a5))
* **download:** add floating transfer trigger and oauth client caching ([17688e4](https://github.com/sebix7/Prydrive/commit/17688e482da2187fbb188976875ab66c122c4b57))
* **download:** implement main process sequential streaming pipeline and queue manager ([2ee71a7](https://github.com/sebix7/Prydrive/commit/2ee71a7c5b4a1e142761c1d7372a4bd051afaca3))
* **explorer:** add row download action button with event decoupling and clearance ([c8bd8a5](https://github.com/sebix7/Prydrive/commit/c8bd8a52d412843b332ca88a7308e7579fa4bf4b))
* **explorer:** implement google workspace export format selection menu ([45548f1](https://github.com/sebix7/Prydrive/commit/45548f132bd94181297b1024d2e81516b2b965f9))
* **i18n:** complete bilingual localization parity for download transfers ([b91f479](https://github.com/sebix7/Prydrive/commit/b91f4796a18ca72bf9b91993241706e2e0fe10bd))


### Documentation

* **memory:** record v0.10.0 item details popover release ([db3fb06](https://github.com/sebix7/Prydrive/commit/db3fb066c3877e414e579acd3da4ddd362409640))

## [0.10.0](https://github.com/sebix7/Prydrive/compare/v0.9.1...v0.10.0) (2026-11-19)


### Features

* **explorer:** convert file explorer table to two-column layout ([8b29a04](https://github.com/sebix7/Prydrive/commit/8b29a04c2d4a0d5399f210582e8d9ce9cecdf042))
* **explorer:** implement item details button and fix panel focus leak ([e49eca4](https://github.com/sebix7/Prydrive/commit/e49eca48f75148039a8be39ac9e9d0448de63f0d))
* **explorer:** implement popover dismissal machine and dynamic re-anchoring ([5b38bf6](https://github.com/sebix7/Prydrive/commit/5b38bf620325f90f0ee84f6c116e761d8a969646))
* **explorer:** implement swiss archive item details popover and boundary positioning ([b126584](https://github.com/sebix7/Prydrive/commit/b126584d4048ae2924a0d8d7aeda74c9c0d5dc2b))


### Documentation

* **memory:** record v0.9.1 swiss archive controls patch release ([3cf7659](https://github.com/sebix7/Prydrive/commit/3cf7659843e0fb7b3d9f4a896270243a5531bb4a))

## [0.9.1](https://github.com/sebix7/Prydrive/compare/v0.9.0...v0.9.1) (2026-11-17)


### Code Refactoring

* **shell:** move refresh button to header and left-align status metrics ([14e05f2](https://github.com/sebix7/Prydrive/commit/14e05f238694df080ff264eaeb83080eff41b382))
* **shell:** reorder top-right utility cluster controls ([d7e91d4](https://github.com/sebix7/Prydrive/commit/d7e91d49983f03a31b88302c7103e282fbe1ee7e))


### Documentation

* **memory:** record v0.9.0 explorer breadcrumbs release ([c474d20](https://github.com/sebix7/Prydrive/commit/c474d208b16068a48d07d2cd082b780765fd4d57))

## [0.9.0](https://github.com/sebix7/Prydrive/compare/v0.8.0...v0.9.0) (2026-11-16)


### Features

* **explorer:** add persistent breadcrumb bar and root path localization ([b1d6ca1](https://github.com/sebix7/Prydrive/commit/b1d6ca152600d451e3da5659694f7d46ce960232))
* **explorer:** add wheel scrolling, responsive auto-scroll, and nav chevrons ([11836af](https://github.com/sebix7/Prydrive/commit/11836af3a94ffa73105a92b222d9314e46d93696))


### Documentation

* **memory:** record v0.8.0 panel toggle controls release ([2f122b2](https://github.com/sebix7/Prydrive/commit/2f122b28ecc0fee54c71fe6c307a7895650e4e9c))

## [0.8.0](https://github.com/sebix7/Prydrive/compare/v0.7.0...v0.8.0) (2026-11-14)


### Features

* **shell:** add adaptive rail toggle and responsive auto-collapse ([1414521](https://github.com/sebix7/Prydrive/commit/141452160109ee8debe5775571c965f4dae06529))
* **shell:** add top-left header panel toggle cluster ([3236901](https://github.com/sebix7/Prydrive/commit/3236901470b67c0b4b8a29b9a6038d6115c91600))
* **shell:** implement compact panel overlays and bidirectional mutual exclusion ([b5dac32](https://github.com/sebix7/Prydrive/commit/b5dac32ca2a041debb774bdcc39f0effa1b8ff06))


### Documentation

* **memory:** record v0.7.0 cloud providers release ([23f1eb4](https://github.com/sebix7/Prydrive/commit/23f1eb42929af0962f9d88ff417561b3b57ea6f9))

## [0.7.0](https://github.com/sebix7/Prydrive/compare/v0.6.2...v0.7.0) (2026-11-12)


### Features

* **auth:** add adaptive upcoming cloud providers showcase ([57ef14a](https://github.com/sebix7/Prydrive/commit/57ef14a9e1173203b6cb49a574fa9de59b2f1e28))
* **auth:** add google drive brand connection button and agnostic subtitle ([65fd3a2](https://github.com/sebix7/Prydrive/commit/65fd3a2680db338c917b1e6c7cc2bf905644e64c))
* **auth:** implement non-interactive guardrails and tooltips for upcoming providers ([23dcb3f](https://github.com/sebix7/Prydrive/commit/23dcb3f1d0aabd5108361cd76d665c2e28af1be7))


### Documentation

* **memory:** record v0.6.2 branding release ([d6b2c4d](https://github.com/sebix7/Prydrive/commit/d6b2c4d78863a48388e9a4de70ca0ce1d2c22991))

## [0.6.2](https://github.com/sebix7/Prydrive/compare/v0.6.1...v0.6.2) (2026-11-10)


### Bug Fixes

* **branding:** unify brand mark badge and enforce white cutout contrast ([346bb11](https://github.com/sebix7/Prydrive/commit/346bb11ada8084675c7f2d3d659d22793a207da9))


### Documentation

* **memory:** record v0.6.1 branding release ([44786ba](https://github.com/sebix7/Prydrive/commit/44786ba4a9ca376a90c40a1680861542ae51eac1))

## [0.6.1](https://github.com/sebix7/Prydrive/compare/v0.6.0...v0.6.1) (2026-11-10)


### Features

* **branding:** implement two-tone brand wordmark and invert favicon styling ([9a24d01](https://github.com/sebix7/Prydrive/commit/9a24d011a5da9a2418ab82d70367ca1ac88d1f49))


### Documentation

* **memory:** record spec 007 validation closure and v0.6.0 release ([d3f82ba](https://github.com/sebix7/Prydrive/commit/d3f82ba7f0f8750967b0d2c5a28b88fb65625fbc))

## [0.6.0](https://github.com/sebix7/Prydrive/compare/v0.5.0...v0.6.0) (2026-11-10)


### Features

* **tree:** implement bidirectional tree sync, auto-expand, and reset refresh ([144bca6](https://github.com/sebix7/Prydrive/commit/144bca6ca005b25c00e67b84051898382651b17d))
* **tree:** implement collapsible directory tree panel state and rail divider toggle ([454abb1](https://github.com/sebix7/Prydrive/commit/454abb1b391f8696aef6de4c370f79bdfba4a1ee))
* **tree:** implement folder-only query filtering, lazy tree helpers, and boxed expanders ([06c596b](https://github.com/sebix7/Prydrive/commit/06c596b628ce1dfa316e7be108d7023ed57e92fc))
* **tree:** implement swiss archive tree strip, tooltips, and retry state ([1fb2ba1](https://github.com/sebix7/Prydrive/commit/1fb2ba157edb803bd2ac95ed14259fea1395559f))


### Documentation

* **memory:** record spec 006 validation closure and v0.5.0 release ([3e51583](https://github.com/sebix7/Prydrive/commit/3e51583ebc2df702465ded9afb533050d607f1ac))

## [0.5.0](https://github.com/sebix7/Prydrive/compare/v0.4.0...v0.5.0) (2026-11-09)


### Features

* **auth:** implement swiss archive pre-authentication and offline views ([83ff483](https://github.com/sebix7/Prydrive/commit/83ff48303ffe7f67252fc3829560bee450deed29)), closes [#1B44E8](https://github.com/sebix7/Prydrive/issues/1B44E8) [#3B66](https://github.com/sebix7/Prydrive/issues/3B66)
* **theme:** implement swiss archive palettes, typography, and surface tokens ([73cd606](https://github.com/sebix7/Prydrive/commit/73cd6060623b727098e4b36daf0da787a324d348)), closes [#FAF9F6](https://github.com/sebix7/Prydrive/issues/FAF9F6) [#F2F0](https://github.com/sebix7/Prydrive/issues/F2F0) [#C9C6](https://github.com/sebix7/Prydrive/issues/C9C6) [#1B44E8](https://github.com/sebix7/Prydrive/issues/1B44E8) [#101216](https://github.com/sebix7/Prydrive/issues/101216) [#15181](https://github.com/sebix7/Prydrive/issues/15181) [#181C23](https://github.com/sebix7/Prydrive/issues/181C23) [#2C323](https://github.com/sebix7/Prydrive/issues/2C323) [#3B66](https://github.com/sebix7/Prydrive/issues/3B66)
* **ui:** implement swiss archive desktop shell and file explorer table ([0456c33](https://github.com/sebix7/Prydrive/commit/0456c33274d075d0c721a28c8844e3e129b31806))
* **ui:** implement swiss archive modals, brand mark unification, and favicons ([913f1ae](https://github.com/sebix7/Prydrive/commit/913f1ae1907fde6919c7abf95da0cbd74ab75836))


### Documentation

* **memory:** record spec 005 validation closure and v0.4.0 release ([843bc14](https://github.com/sebix7/Prydrive/commit/843bc14b8146d73bc0f7a8ebfce3c7fb26873801))

## [0.4.0](https://github.com/sebix7/Prydrive/compare/v0.3.0...v0.4.0) (2026-11-08)


### Features

* **i18n:** add bilingual localization parity for theme controls ([fccc6a9](https://github.com/sebix7/Prydrive/commit/fccc6a9da18723fca20a0d5cb83f6adedb19bff3))
* **menu:** add theme flyout submenu in top options menu bar ([a0b7e43](https://github.com/sebix7/Prydrive/commit/a0b7e43fcdc88575ad8270a25c4dc29b0aa17c38))
* **theme:** add moon/sun theme toggle button on sign-in and offline screens ([0278a45](https://github.com/sebix7/Prydrive/commit/0278a4510ad81228742e63979e1d49d4f1480290))
* **theme:** implement os default theme detection, persistence, and useTheme hook ([5275d0e](https://github.com/sebix7/Prydrive/commit/5275d0eec73d561618d664760a1d8a9638a558d6))
* **theme:** implement uniform light and dark styling across all views and modals ([10d70ce](https://github.com/sebix7/Prydrive/commit/10d70ceb7c669448c0a5e4e6ddb27fbee128433b))


### Documentation

* **memory:** mark spec 004 as implemented and log v0.3.0 release ([26bcb42](https://github.com/sebix7/Prydrive/commit/26bcb42c2c4bc21669457df952760af8b72498df))

## [0.3.0](https://github.com/sebix7/Prydrive/compare/v0.2.1...v0.3.0) (2026-11-05)


### Features

* **explorer:** implement directory listing ipc and compact file table ([4398dff](https://github.com/sebix7/Prydrive/commit/4398dff3e9ca2ccde922478d4a23c93a6f52a84e))
* **explorer:** implement empty folder state, scroll pagination, and error resilience ([ee4b547](https://github.com/sebix7/Prydrive/commit/ee4b5470e5cb91ae1d3757be56523542508ba1f9))
* **explorer:** implement folder navigation, parent row, and spinner ([6873720](https://github.com/sebix7/Prydrive/commit/68737209b4d1056f36f7c6b53b8a33fada9d26ab))
* **explorer:** implement persistent bottom status bar and manual refresh ([d28bc95](https://github.com/sebix7/Prydrive/commit/d28bc954018ce8ce72d6bea761e6dc24f41e5291))
* **explorer:** implement row selection, no-op file double-click, and unified rail access ([76aae11](https://github.com/sebix7/Prydrive/commit/76aae117ce60111bdfcddc576ba8e7d26fe16c5a))
* **i18n:** implement bilingual localization parity for drive explorer ([80f650e](https://github.com/sebix7/Prydrive/commit/80f650e4c7e75e62b933fa6025696b0ea9c55f5b))


### Documentation

* **memory:** log v0.2.1 release completion in current status ([d6412d5](https://github.com/sebix7/Prydrive/commit/d6412d52964141c83547fe85bba1501f2b1c2a8f))

## [0.2.1](https://github.com/sebix7/Prydrive/compare/v0.2.0...v0.2.1) (2026-11-04)


### Features

* **about:** add contact email with mailto and copy-to-clipboard action ([19cdacb](https://github.com/sebix7/Prydrive/commit/19cdacb5da114268984f84ebc7c1bc43ff75f87d))
* **about:** llo management board link to about modal ([45dc8f8](https://github.com/sebix7/Prydrive/commit/45dc8f86557e26ff1632bd7d6c0efa3739ede819))
* **about:** localize metadata links and copy action tooltips ([5379f66](https://github.com/sebix7/Prydrive/commit/5379f662e1dad2c3b144ff893065d858279b167d))


### Documentation

* **memory:** log v0.2.0 release completion in current status ([5e9a118](https://github.com/sebix7/Prydrive/commit/5e9a118d3981f2f5fd4e859168abc853b4478c26))
* **memory:** update memory status after completing spec 003 ([d6d0b53](https://github.com/sebix7/Prydrive/commit/d6d0b531f74b500793af93e42a791ef95ea0e6e1))

## [0.2.0](https://github.com/sebix7/Prydrive/compare/v0.1.0...v0.2.0) (2026-11-04)


### Features

* **shell:** implement 4-zone desktop application shell container and state machine ([60d8f38](https://github.com/sebix7/Prydrive/commit/60d8f38bb22e91b823800b9cc4f442ad6d2145ae))
* **shell:** implement bilingual localization parity across desktop shell ([65e5c9c](https://github.com/sebix7/Prydrive/commit/65e5c9c6cacd04b281fa48297e5925b9975304fe))
* **shell:** implement collapsible telemetry sidebar and responsive layout ([a107e46](https://github.com/sebix7/Prydrive/commit/a107e46c950e854a976ee8feaab15e7c10777807))
* **shell:** implement horizontal menu bar, about modal, and dynamic versioning ([ac79b96](https://github.com/sebix7/Prydrive/commit/ac79b96226073065c83ef1c647e38edfa5e31b4f))
* **shell:** implement left navigation rail and update google drive branding ([1cf77dd](https://github.com/sebix7/Prydrive/commit/1cf77ddacca5a7b30526fddf23eccb1bc1b8aa92))


### Documentation

* **memory:** log v0.1.0 baseline release completion in current status ([160523b](https://github.com/sebix7/Prydrive/commit/160523ba1dd3dac559cb48a4bc7fc986e4e7ce0d))

## 0.1.0 (2026-11-01)


### Features

* **auth:** implement account disconnection flow and confirmation modal ([182310c](https://github.com/sebix7/Prydrive/commit/182310c6cb5f91aa0a8e7ae0cf494bc95c81bf8d))
* **auth:** implement authenticated header and storage quota progress bar ([a41b859](https://github.com/sebix7/Prydrive/commit/a41b8599d2af263d943f1875a193e40a22957988))
* **auth:** implement google oauth loopback flow and waiting modal ([b0f6404](https://github.com/sebix7/Prydrive/commit/b0f6404d409a5ea476c0b55a2f726f419a4480df))
* **auth:** implement interactive bilingual english and spanish localization ([cf2d190](https://github.com/sebix7/Prydrive/commit/cf2d190b68ce072371cf60095c51354bf9e12457))
* **auth:** implement silent session restore and offline mode handling ([d1c8947](https://github.com/sebix7/Prydrive/commit/d1c894750ea483eaa63d9418124556e8d36dab20))


### Documentation

* **memory:** update status after initial push to remote ([21e9621](https://github.com/sebix7/Prydrive/commit/21e9621a38b6411a5a0d8f69b7e2d4a5e6a59073))

# Changelog

## [0.6.0](https://github.com/cheminfo/service-monitor/compare/service-accounts-backend-v0.5.0...service-accounts-backend-v0.6.0) (2026-12-27)


### Features

* show a read account the statistics of the site only ([3a80019](https://github.com/cheminfo/service-monitor/commit/3a80019a5ad599886453c01aed0da3ffa9636347))

## [0.5.0](https://github.com/cheminfo/service-monitor/compare/service-accounts-backend-v0.4.0...service-accounts-backend-v0.5.0) (2026-12-19)


### Features

* **accounts-backend:** create only the first account from the .env ([9739365](https://github.com/cheminfo/service-monitor/commit/973936525f6f514da0bc09ed055b37f3178041c9))

## [0.4.0](https://github.com/cheminfo/service-monitor/compare/service-accounts-backend-v0.3.0...service-accounts-backend-v0.4.0) (2026-11-03)


### Features

* **accounts-backend:** keep accounts in a host's own table, with per-account API tokens ([5279bf3](https://github.com/cheminfo/service-monitor/commit/5279bf31f75f20566d8d565234bef953b855bf0e))

## [0.3.0](https://github.com/cheminfo/service-monitor/compare/service-accounts-backend-v0.2.0...service-accounts-backend-v0.3.0) (2026-10-28)


### Features

* **accounts-backend:** sign in with one shared password ([36373ce](https://github.com/cheminfo/service-monitor/commit/36373ce3af297cf1d2ba9121a44219c86d6aacb7))

## [0.2.0](https://github.com/cheminfo/service-monitor/compare/service-accounts-backend-v0.1.0...service-accounts-backend-v0.2.0) (2026-10-26)


### ⚠ BREAKING CHANGES

* COOKIE_SECRET is required in production, ADMIN_PASSWORD is authoritative at every start, and existing accounts become administrators.

### Features

* give service-accounts roles and sessions remembered for 400 days ([9cbcd64](https://github.com/cheminfo/service-monitor/commit/9cbcd643e1baec2b5504a7eb7a2e99525e169774))
* tell an open route who is signed in, refusing nobody ([71d35ef](https://github.com/cheminfo/service-monitor/commit/71d35efc463873c87d83ae50a31fa5a3a6a476f8))

## 0.1.0 (2026-10-22)


### Features

* share the operators' sign-in as service-accounts-backend and -frontend ([f756427](https://github.com/cheminfo/service-monitor/commit/f756427099e6a268d4c1a746d6f9c0d08d1f92ed))

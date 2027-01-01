# Changelog

## [0.14.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.13.0...service-monitor-backend-v0.14.0) (2027-01-01)


### Features

* sort, search, page and export the address tables ([04f47e3](https://github.com/cheminfo/service-monitor/commit/04f47e3958c98bee14c51f885b3228e8c26735e5))

## [0.13.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.12.0...service-monitor-backend-v0.13.0) (2026-12-28)


### Features

* share the drawing of a SQLite schema ([90681b3](https://github.com/cheminfo/service-monitor/commit/90681b33b9daee7c1fb1cec30f92fb5102ed1d0f))
* share the service logger of the backends ([23fe0c0](https://github.com/cheminfo/service-monitor/commit/23fe0c08bbda22df822763711f5abb6f5fd5a1f3))
* share the setting aside of a store made before 0.8 ([9fb130f](https://github.com/cheminfo/service-monitor/commit/9fb130f9230a90b3448a4314cf8d7c9c780a8426))

## [0.12.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.11.0...service-monitor-backend-v0.12.0) (2026-12-27)


### Features

* show a read account the statistics of the site only ([3a80019](https://github.com/cheminfo/service-monitor/commit/3a80019a5ad599886453c01aed0da3ffa9636347))

## [0.11.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.10.0...service-monitor-backend-v0.11.0) (2026-12-24)


### Features

* answer the health of the server at /health to a token ([#22](https://github.com/cheminfo/service-monitor/issues/22)) ([2dfe764](https://github.com/cheminfo/service-monitor/commit/2dfe764ec2473504c3d75ed7e0d9c8b33eb4b2f6))

## [0.10.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.9.0...service-monitor-backend-v0.10.0) (2026-12-24)


### Features

* show what the data folder holds in the overview ([#15](https://github.com/cheminfo/service-monitor/issues/15)) ([f1a1a46](https://github.com/cheminfo/service-monitor/commit/f1a1a4681bac4370614a6d85100ab92634d7d996))

## [0.9.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.8.0...service-monitor-backend-v0.9.0) (2026-12-24)


### Features

* keep the usage of every month for good, and fill a new store from the access log ([cfad84f](https://github.com/cheminfo/service-monitor/commit/cfad84f5b5ecc1ad0c281d8fffd71717c51c03aa))
* show the requests of each route by source ([8f0280f](https://github.com/cheminfo/service-monitor/commit/8f0280f0b1d3edbdcca13a864fd0fdd24cc0f8f9))

## [0.8.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.7.0...service-monitor-backend-v0.8.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* give each token to a rule, add the lines of a rule on request, and merge the migrations

### Features

* give each token to a rule, add the lines of a rule on request, and merge the migrations ([c169e23](https://github.com/cheminfo/service-monitor/commit/c169e234c890fcc99d3fd9f74091f47f758bbd72))

## [0.7.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.6.0...service-monitor-backend-v0.7.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* let a token open one line of a rule, and tell a client what it may send

### Features

* let a token open one line of a rule, and tell a client what it may send ([c1ef845](https://github.com/cheminfo/service-monitor/commit/c1ef8456cf1abb69596a62b500336f086a78e3d4))

## [0.6.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.5.0...service-monitor-backend-v0.6.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* name the part of a route in a field of its own

### Features

* list the access rules in the order they are tried ([33f3e61](https://github.com/cheminfo/service-monitor/commit/33f3e61cf2808f9cf540923eb48e2e4a3e608acf))
* name the part of a route in a field of its own ([33f3e61](https://github.com/cheminfo/service-monitor/commit/33f3e61cf2808f9cf540923eb48e2e4a3e608acf))
* show the tokens of a rule, and create one from it only ([33f3e61](https://github.com/cheminfo/service-monitor/commit/33f3e61cf2808f9cf540923eb48e2e4a3e608acf))

## [0.5.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.4.0...service-monitor-backend-v0.5.0) (2026-12-19)


### Features

* **backend:** guard a part of a route apart, and let it need a token ([59b5464](https://github.com/cheminfo/service-monitor/commit/59b5464100d9954cc8a9c3171122a0223b835fb0))

## [0.4.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.3.0...service-monitor-backend-v0.4.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* access rules now carry a policy and limits per group of routes.

### Features

* limit the guarded routes per address range and per access token ([7df61d6](https://github.com/cheminfo/service-monitor/commit/7df61d6c35b95a6e408e32511a385c9ee3e6d8a6))

## [0.3.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.2.0...service-monitor-backend-v0.3.0) (2026-12-18)


### Features

* record every request and guard access by address range ([8fc695f](https://github.com/cheminfo/service-monitor/commit/8fc695f2f921169ed6a6c28f5499dafdc29c94d9))

## [0.2.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.1.1...service-monitor-backend-v0.2.0) (2026-11-29)


### Features

* run each process's jobs, and show them in a Jobs tab ([d9db2be](https://github.com/cheminfo/service-monitor/commit/d9db2be1e67f0f30cfef02e8d2b42084805ab7d2))

## [0.1.1](https://github.com/cheminfo/service-monitor/compare/service-monitor-backend-v0.1.0...service-monitor-backend-v0.1.1) (2026-10-26)


### Bug Fixes

* retry a failed read of the logs while live, and keep every filter clearable ([c669ff9](https://github.com/cheminfo/service-monitor/commit/c669ff9c4546a45711f28a96708cfa0aaf693f03))

## 0.1.0 (2026-10-22)


### Features

* judge a service's health at /status, open the store once, and show it all on one page ([0580e34](https://github.com/cheminfo/service-monitor/commit/0580e34ddc488d766866f5b7e10db7ce95bdf75c))
* keep and read the logs and status of every process of a service ([7881f4b](https://github.com/cheminfo/service-monitor/commit/7881f4bef8757ad82cf3e33c087f43669aea0f4b))
* keep the monitor store at one path, sqlite/monitor.sqlite of DATA_DIR ([4d6cbd3](https://github.com/cheminfo/service-monitor/commit/4d6cbd32f700e2a7d11c8e1a59879a54be36edee))

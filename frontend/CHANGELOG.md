# Changelog

## [0.12.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.11.0...service-monitor-frontend-v0.12.0) (2026-12-27)


### Features

* show a read account the statistics of the site only ([3a80019](https://github.com/cheminfo/service-monitor/commit/3a80019a5ad599886453c01aed0da3ffa9636347))

## [0.11.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.10.0...service-monitor-frontend-v0.11.0) (2026-12-24)


### Features

* let a site add its own tabs and panels to the System page ([#20](https://github.com/cheminfo/service-monitor/issues/20)) ([1e4cbc7](https://github.com/cheminfo/service-monitor/commit/1e4cbc7c407be02a28b6d512dedf6779a5e8f7cf))

## [0.10.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.9.0...service-monitor-frontend-v0.10.0) (2026-12-24)


### Features

* show the access rules as a tree ([3e41572](https://github.com/cheminfo/service-monitor/commit/3e41572b3b59725d485b74faaa6c73400c101b09))
* show the latest requests as a grid of pictures the host draws ([655f4f1](https://github.com/cheminfo/service-monitor/commit/655f4f139365380f3d2c03d71ad9b098422b9504))

## [0.9.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.8.0...service-monitor-frontend-v0.9.0) (2026-12-24)


### Features

* show what the data folder holds in the overview ([#15](https://github.com/cheminfo/service-monitor/issues/15)) ([f1a1a46](https://github.com/cheminfo/service-monitor/commit/f1a1a4681bac4370614a6d85100ab92634d7d996))

## [0.8.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.7.0...service-monitor-frontend-v0.8.0) (2026-12-24)


### Features

* keep the usage of every month for good, and fill a new store from the access log ([cfad84f](https://github.com/cheminfo/service-monitor/commit/cfad84f5b5ecc1ad0c281d8fffd71717c51c03aa))
* show the requests of each route by source ([8f0280f](https://github.com/cheminfo/service-monitor/commit/8f0280f0b1d3edbdcca13a864fd0fdd24cc0f8f9))

## [0.7.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.6.0...service-monitor-frontend-v0.7.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* give each token to a rule, add the lines of a rule on request, and merge the migrations

### Features

* give each token to a rule, add the lines of a rule on request, and merge the migrations ([c169e23](https://github.com/cheminfo/service-monitor/commit/c169e234c890fcc99d3fd9f74091f47f758bbd72))

## [0.6.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.5.0...service-monitor-frontend-v0.6.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* let a token open one line of a rule, and tell a client what it may send

### Features

* keep the head of the access tables in sight while the page scrolls ([f18f1ce](https://github.com/cheminfo/service-monitor/commit/f18f1ce582d7df2e2cb685ad048bf9d25cfa4fc2))
* let a token open one line of a rule, and tell a client what it may send ([c1ef845](https://github.com/cheminfo/service-monitor/commit/c1ef8456cf1abb69596a62b500336f086a78e3d4))

## [0.5.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.4.0...service-monitor-frontend-v0.5.0) (2026-12-20)


### ⚠ BREAKING CHANGES

* name the part of a route in a field of its own

### Features

* list the access rules in the order they are tried ([33f3e61](https://github.com/cheminfo/service-monitor/commit/33f3e61cf2808f9cf540923eb48e2e4a3e608acf))
* name the part of a route in a field of its own ([33f3e61](https://github.com/cheminfo/service-monitor/commit/33f3e61cf2808f9cf540923eb48e2e4a3e608acf))
* show the tokens of a rule, and create one from it only ([33f3e61](https://github.com/cheminfo/service-monitor/commit/33f3e61cf2808f9cf540923eb48e2e4a3e608acf))

## [0.4.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.3.0...service-monitor-frontend-v0.4.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* needs service-monitor-backend 0.4.0.
* access rules now carry a policy and limits per group of routes.

### Features

* limit the guarded routes per address range and per access token ([7df61d6](https://github.com/cheminfo/service-monitor/commit/7df61d6c35b95a6e408e32511a385c9ee3e6d8a6))
* manage the limits per route and the access tokens ([3a64e91](https://github.com/cheminfo/service-monitor/commit/3a64e9187078b193b5fb24892b7dbb6c00ac9924))

## [0.3.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.2.1...service-monitor-frontend-v0.3.0) (2026-12-18)


### Features

* show the requests and manage the address rules ([093ef15](https://github.com/cheminfo/service-monitor/commit/093ef151e059ceba1c237b9345a82e3c526696fb))

## [0.2.1](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.2.0...service-monitor-frontend-v0.2.1) (2026-11-29)


### Bug Fixes

* say when a job runs by a rule of its own, and keep Run now in view on a phone ([f79b9bc](https://github.com/cheminfo/service-monitor/commit/f79b9bc142268e5627f7b92d22e5fa33f122f8ec))

## [0.2.0](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.1.1...service-monitor-frontend-v0.2.0) (2026-11-29)


### Features

* run each process's jobs, and show them in a Jobs tab ([d9db2be](https://github.com/cheminfo/service-monitor/commit/d9db2be1e67f0f30cfef02e8d2b42084805ab7d2))

## [0.1.1](https://github.com/cheminfo/service-monitor/compare/service-monitor-frontend-v0.1.0...service-monitor-frontend-v0.1.1) (2026-10-26)


### Bug Fixes

* retry a failed read of the logs while live, and keep every filter clearable ([c669ff9](https://github.com/cheminfo/service-monitor/commit/c669ff9c4546a45711f28a96708cfa0aaf693f03))

## 0.1.0 (2026-10-22)


### Features

* judge a service's health at /status, open the store once, and show it all on one page ([0580e34](https://github.com/cheminfo/service-monitor/commit/0580e34ddc488d766866f5b7e10db7ce95bdf75c))
* keep and read the logs and status of every process of a service ([7881f4b](https://github.com/cheminfo/service-monitor/commit/7881f4bef8757ad82cf3e33c087f43669aea0f4b))

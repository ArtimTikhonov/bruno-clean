# Выпуск сборок этого форка

[Release Bruno → Run workflow](https://github.com/ArtimTikhonov/bruno-clean/actions/workflows/release.yml)
повышает версию в `main`, обновляет CHANGELOG и публикует сборки. По умолчанию выбран `patch`.

Подробная инструкция: [Версии и выпуск релизов](docs/fork/versioning.md).

Windows x64 и Linux x64 публикуются в GitHub Releases по тегам `fork-vX.Y.Z`
после проверок обеих платформ. Публикация upstream npm-пакетов, Homebrew,
Winget и других каналов оригинального Bruno этим форком не выполняется.

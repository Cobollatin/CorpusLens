#!/usr/bin/env bash
# Runs one step on the .NET solution. Usage: dotnet.sh <format | test | publish-api>
set -euo pipefail

if [[ -n ${CORPUSLENS_DOTNET_PROBLEM:-} ]]; then
  echo "$CORPUSLENS_DOTNET_PROBLEM" >&2
  exit 1
fi
export NUGET_PACKAGES=$CORPUSLENS_NUGET_PACKAGES
# No build process may outlive this step, because its folder is deleted afterwards.
export MSBUILDDISABLENODEREUSE=1 DOTNET_CLI_USE_MSBUILD_SERVER=0
# The advisory check needs the network. It runs when Dockerfile.gate restores the packages.
export NuGetAudit=false
dotnet() { "$CORPUSLENS_DOTNET" "$@"; }

# PathMap keeps the temporary folder name out of the binaries.
build=(--configuration Release --no-restore -p:TreatWarningsAsErrors=true -p:PathMap="$PWD=/_" -p:UseSharedCompilation=false)

case $1 in
  format)
    dotnet restore CorpusLens.sln --locked-mode
    dotnet format CorpusLens.sln --no-restore --verify-no-changes
    ;;
  test)
    dotnet restore CorpusLens.sln --locked-mode
    dotnet build CorpusLens.sln "${build[@]}"
    dotnet test CorpusLens.sln --configuration Release --no-build --no-restore --disable-build-servers -m:1
    ;;
  publish-api)
    api=src/CorpusLens.Api/CorpusLens.Api.csproj
    dotnet restore "$api" --locked-mode
    dotnet publish "$api" "${build[@]}" -p:UseAppHost=false --output "$ARCHIVE_DIR"
    ;;
  *)
    echo "Unknown step: $1" >&2
    exit 2
    ;;
esac

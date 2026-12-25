"""Finds the tools that Nx and MSBuild need and records their versions.

The result is one file, @host_tools//:tools.env. Every target reads it, so a changed Node or .NET
version, or a changed dependency folder, invalidates the cached results. A missing tool is recorded
as a problem and fails only the targets that need it.
"""

_NODE_MAJOR = "22"
_DOTNET_BAND = "10.0."

def _version(rctx, tool, args):
    result = rctx.execute([tool] + args)
    return result.stdout.strip() if result.return_code == 0 else ""

def _quote(value):
    return "'" + str(value).replace("'", "'\\''") + "'"

def _node(rctx):
    node = rctx.which("node")
    version = _version(rctx, node, ["--version"]) if node else ""
    if not version.startswith("v%s." % _NODE_MAJOR):
        return {"NODE_PROBLEM": "Node %s is required, found: %s" % (_NODE_MAJOR, version or "none")}

    configured = rctx.getenv("CORPUSLENS_NODE_MODULES")
    modules = rctx.path(configured) if configured else rctx.workspace_root.get_child("web", "node_modules")
    installed = modules.get_child(".package-lock.json")
    if not installed.exists:
        return {"NODE_PROBLEM": "web/node_modules is missing. Run npm ci in web/"}

    rctx.watch(installed)
    lock = rctx.path(Label("//:web/package-lock.json"))
    rctx.watch(lock)
    check = rctx.execute([node, rctx.path(Label("//tools/bazel:check-node-modules.mjs")), lock, installed])
    if check.return_code != 0:
        return {"NODE_PROBLEM": "web/node_modules does not match package-lock.json. Run npm ci in web/. " + check.stderr.strip()}

    return {
        "NODE": node,
        "NODE_VERSION": version,
        "NODE_MODULES": modules,
    }

def _dotnet(rctx):
    dotnet = rctx.which("dotnet")
    version = _version(rctx, dotnet, ["--version"]) if dotnet else ""
    if not version.startswith(_DOTNET_BAND):
        return {"DOTNET_PROBLEM": "The .NET %sx SDK is required, found: %s" % (_DOTNET_BAND, version or "none")}

    packages = rctx.getenv("NUGET_PACKAGES")
    if not packages:
        home = rctx.getenv("USERPROFILE") or rctx.getenv("HOME") or ""
        packages = home.replace("\\", "/") + "/.nuget/packages"

    return {
        "DOTNET": dotnet,
        "DOTNET_VERSION": version,
        "NUGET_PACKAGES": packages,
    }

def _optional(rctx, name, args):
    tool = rctx.which(name)
    key = name.upper()
    return {key: tool or "", key + "_VERSION": _version(rctx, tool, args) if tool else ""}

def _host_tools_impl(rctx):
    values = {}
    values.update(_node(rctx))
    values.update(_dotnet(rctx))
    values.update(_optional(rctx, "actionlint", ["-version"]))
    values.update(_optional(rctx, "shellcheck", ["--version"]))
    values.update(_optional(rctx, "pwsh", ["-NoLogo", "-NoProfile", "-Command", "$PSVersionTable.PSVersion.ToString()"]))
    rctx.file("tools.env", "".join([
        "export CORPUSLENS_%s=%s\n" % (key, _quote(values[key]))
        for key in sorted(values)
    ]))
    rctx.file("BUILD.bazel", 'exports_files(["tools.env"])\n')

_host_tools = repository_rule(
    implementation = _host_tools_impl,
    configure = True,
    local = True,
)

def _host_tools_extension_impl(module_ctx):
    _host_tools(name = "host_tools")
    return module_ctx.extension_metadata(reproducible = True)

host_tools = module_extension(implementation = _host_tools_extension_impl)

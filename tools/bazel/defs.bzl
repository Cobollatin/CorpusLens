"""Rules that run an existing build tool on a clean copy of the declared files.

Each target copies its `srcs` into an empty folder and runs its command there. A file that a target
does not declare is not in the copy, so a missing declaration fails instead of giving a stale
cached result. Nothing is ever written to the source tree.
"""

def _quote(value):
    return "'" + value.replace("'", "'\\''") + "'"

def _manifest(ctx):
    manifest = ctx.actions.declare_file(ctx.label.name + ".files")
    ctx.actions.write(manifest, "".join([f.short_path + "\n" for f in ctx.files.srcs]))
    return manifest

def _workspace_test_impl(ctx):
    manifest = _manifest(ctx)
    launcher = ctx.actions.declare_file(ctx.label.name + ".sh")
    ctx.actions.write(
        launcher,
        "#!/usr/bin/env bash\nexec bash {run} {env} {manifest} test {command}\n".format(
            run = _quote(ctx.file._run.short_path),
            env = _quote(ctx.file._tools_env.short_path),
            manifest = _quote(manifest.short_path),
            command = " ".join([_quote(part) for part in ctx.attr.command]),
        ),
        is_executable = True,
    )
    return [DefaultInfo(
        executable = launcher,
        runfiles = ctx.runfiles(files = ctx.files.srcs + [manifest, ctx.file._run, ctx.file._tools_env]),
    )]

def _workspace_archive_impl(ctx):
    manifest = _manifest(ctx)
    archive = ctx.actions.declare_file(ctx.label.name + ".tar")
    ctx.actions.run_shell(
        inputs = ctx.files.srcs + [manifest, ctx.file._run, ctx.file._tools_env],
        outputs = [archive],
        command = 'bash "$@"',
        arguments = [
            ctx.file._run.path,
            ctx.file._tools_env.path,
            manifest.path,
            archive.path,
        ] + ctx.attr.command,
        mnemonic = "CorpusLensArchive",
        progress_message = "Building %{label}",
        use_default_shell_env = True,
    )
    return [DefaultInfo(files = depset([archive]))]

_ATTRS = {
    "command": attr.string_list(
        mandatory = True,
        doc = "The command and its arguments, run from the root of the copy.",
    ),
    "srcs": attr.label_list(
        allow_files = True,
        mandatory = True,
        doc = "Every file of this repository that the command may read.",
    ),
    "_run": attr.label(default = "//tools/bazel:run.sh", allow_single_file = True),
    "_tools_env": attr.label(default = "@host_tools//:tools.env", allow_single_file = True),
}

workspace_test = rule(
    implementation = _workspace_test_impl,
    attrs = _ATTRS,
    test = True,
    doc = "Passes when the command exits with 0.",
)

workspace_archive = rule(
    implementation = _workspace_archive_impl,
    attrs = _ATTRS,
    doc = "Packs the files that the command writes to $ARCHIVE_DIR into a reproducible tar file.",
)

//! A deliberately small recognizer, NOT another PowerShell interpreter. A recognized
//! clause can establish that its arguments are data rather than additional commands.
//! Everything else retains the conservative checks on the original source text.
#[derive(Debug)]
pub(super) struct Call<'a> {
    pub source: &'a str,
    pub words: Vec<String>,
}

/// Split static pipelines into calls and independent statements into pipelines. Reject
/// expansion, redirection, script blocks, shell escapes, nonstandard quotes and comments
/// rather than silently skipping characters that might carry PowerShell semantics.
pub(super) fn parse(source: &str) -> Option<Vec<Vec<Call<'_>>>> {
    if source.len() > 32_000 {
        return None;
    }
    let mut pipelines = Vec::new();
    let mut pipe = Vec::new();
    let mut words = Vec::new();
    let mut word = String::new();
    let mut quoted = None;
    let mut started = false;
    let mut start = 0;
    let mut iter = source.char_indices().peekable();
    while let Some((i, c)) = iter.next() {
        if matches!(
            c,
            '`' | '\0'
                | '\u{2018}'
                | '\u{2019}'
                | '\u{201a}'
                | '\u{201b}'
                | '\u{201c}'
                | '\u{201d}'
                | '\u{201e}'
        ) || (!c.is_ascii() && (c.is_whitespace() || c.is_control()))
        {
            return None;
        }
        if let Some(q) = quoted {
            if c == q {
                if iter.peek().is_some_and(|(_, n)| *n == q) {
                    iter.next();
                    word.push(q);
                } else {
                    quoted = None;
                }
            } else if (q == '"' && c == '$') || matches!(c, '\r' | '\n') {
                return None;
            } else {
                word.push(c);
            }
            continue;
        }
        if matches!(c, '\'' | '"') {
            quoted = Some(c);
            started = true;
            continue;
        }
        if matches!(
            c,
            '$' | '&' | '<' | '>' | '(' | ')' | '{' | '}' | '[' | ']' | '#' | '@' | ','
        ) || (c.is_control() && !matches!(c, '\t' | '\r' | '\n'))
        {
            return None;
        }
        if c.is_ascii_whitespace() || matches!(c, '|' | ';') {
            if started {
                words.push(std::mem::take(&mut word));
                started = false;
            }
            if matches!(c, '|' | ';' | '\r' | '\n') {
                if !words.is_empty() {
                    pipe.push(Call {
                        source: source[start..i].trim(),
                        words: std::mem::take(&mut words),
                    });
                } else if c == '|' || (!pipe.is_empty() && source[start..i].trim().is_empty()) {
                    return None;
                }
                if c != '|' && !pipe.is_empty() {
                    pipelines.push(std::mem::take(&mut pipe));
                }
                start = i + c.len_utf8();
            }
        } else {
            started = true;
            word.push(c);
        }
    }
    if quoted.is_some() {
        return None;
    }
    if started {
        words.push(word);
    }
    if !words.is_empty() {
        pipe.push(Call {
            source: source[start..].trim(),
            words,
        });
    } else if !pipe.is_empty() {
        return None;
    }
    if !pipe.is_empty() {
        pipelines.push(pipe);
    }
    if pipelines.is_empty()
        || pipelines
            .iter()
            .flatten()
            .any(|call| call.words.iter().any(|w| w == "--%"))
    {
        return None;
    }
    Some(pipelines)
}

// Only named operations with known argument roles may opt into data interpretation.
// In particular there is no general exemption for quoted text, git, or shell wrappers.
fn literal_args(args: &[String], switches: &[&str], values: &[&str], dash_dash: bool) -> bool {
    let mut i = 0;
    while i < args.len() {
        let word = &args[i];
        i += 1;
        if dash_dash && word == "--" {
            return true;
        }
        if word.starts_with('-') {
            let (flag, inline) = word
                .split_once('=')
                .map_or((word.as_str(), false), |(k, _)| (k, true));
            if values.contains(&flag) {
                if !inline {
                    if i >= args.len() || args[i].starts_with('-') {
                        return false;
                    }
                    i += 1;
                }
                continue;
            }
            if inline || !switches.contains(&flag) {
                return false;
            }
        }
    }
    true
}
fn common_ps_parameters(args: &[String]) -> bool {
    // PowerShell stream-variable parameters can write into caller state, and provider
    // paths are not necessarily filesystem paths. Leave those to the conservative lane.
    !args
        .iter()
        .any(|w| w.contains("::") || w.to_ascii_lowercase().contains("function:"))
}
fn git_command<'a>(call: &'a Call<'_>) -> Option<(&'a String, &'a [String])> {
    if !matches!(
        call.words[0].to_ascii_lowercase().as_str(),
        "git" | "git.exe"
    ) {
        return None;
    }
    let mut args = &call.words[1..];
    let mut used_c = false;
    while let Some((flag, rest)) = args.split_first() {
        if matches!(
            flag.as_str(),
            "--no-pager" | "--no-optional-locks" | "--literal-pathspecs"
        ) {
            args = rest;
        } else if flag == "-C"
            && !used_c
            && rest
                .first()
                .is_some_and(|v| !v.is_empty() && !v.starts_with('-'))
        {
            used_c = true;
            args = &rest[1..];
        } else {
            break;
        }
    }
    args.split_first()
}

fn git_clean_preview(args: &[String]) -> bool {
    let mut preview = false;
    for arg in args.iter().take_while(|w| w.as_str() != "--") {
        if arg == "--dry-run" {
            preview = true;
            continue;
        }
        if matches!(arg.as_str(), "--force" | "--quiet") {
            continue;
        }
        if let Some(flags) = arg.strip_prefix('-') {
            if flags.is_empty()
                || !flags
                    .chars()
                    .all(|c| matches!(c, 'f' | 'n' | 'q' | 'd' | 'x' | 'X'))
            {
                return false;
            }
            preview |= flags.contains('n');
        }
    }
    preview
}
/// A commit message, tag annotation, or staged filename is not shell code. These
/// operations can still write Git state/run hooks, so recognizing data never
/// silently authorizes them under full-access mode.
pub(super) fn repository_change(call: &Call<'_>) -> bool {
    let Some((op, args)) = git_command(call) else {
        return false;
    };
    if call.words.iter().any(|w| w.contains('"')) {
        return false;
    }
    match op.as_str() {
        "commit" => literal_args(
            args,
            &["-a", "--all", "--amend", "--no-edit", "--signoff", "-s"],
            &["-m", "-am", "--message"],
            true,
        ),
        "add" => literal_args(
            args,
            &[
                "-A",
                "--all",
                "-u",
                "--update",
                "--intent-to-add",
                "-N",
                "-v",
            ],
            &[],
            true,
        ),
        "tag" => literal_args(args, &["-a", "--annotate"], &["-m", "--message"], true),
        "format-patch" => args.iter().all(|w| {
            !w.starts_with('-')
                || matches!(w.as_str(), "--stdout" | "--no-signature")
                || w.strip_prefix('-')
                    .is_some_and(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit()))
        }),
        _ => false,
    }
}

pub(super) fn destructive_git(call: &Call<'_>) -> bool {
    let Some((op, tail)) = git_command(call) else {
        return false;
    };
    if op == "clean" && git_clean_preview(tail) {
        return false;
    }
    tail.iter()
        .take_while(|s| s.as_str() != "--")
        .any(|s| match op.as_str() {
            "reset" => s == "--hard",
            "clean" => {
                s == "--force"
                    || s.strip_prefix('-')
                        .is_some_and(|x| !x.starts_with('-') && x.contains('f'))
            }
            _ => false,
        })
}

pub(super) fn data_operation(call: &Call<'_>) -> bool {
    if call.words.iter().any(|w| w.contains('"')) {
        return false;
    }
    let argv = &call.words;
    let head = argv[0].to_ascii_lowercase();
    let args = &argv[1..];
    match head.as_str() {
        "git" | "git.exe" => {
            let Some((sub, tail)) = git_command(call) else {
                return false;
            };
            if sub == "clean" && git_clean_preview(tail) {
                return true;
            }
            if !matches!(
                sub.as_str(),
                "log"
                    | "show"
                    | "status"
                    | "diff"
                    | "ls-files"
                    | "ls-tree"
                    | "rev-parse"
                    | "for-each-ref"
                    | "branch"
                    | "grep"
            ) {
                return false;
            }
            // Git's -1/-20 notation is a count, not a command or a helper.
            let rest: Vec<_> = tail
                .iter()
                .filter(|w| {
                    !(w.strip_prefix('-')
                        .is_some_and(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit())))
                })
                .cloned()
                .collect();
            literal_args(
                &rest,
                &[
                    "--oneline",
                    "--graph",
                    "--no-decorate",
                    "--no-merges",
                    "--reverse",
                    "--summary",
                    "--numstat",
                    "--stdout",
                    "--no-signature",
                    "--no-renames",
                    "--abbrev",
                    "--check",
                    "--stat",
                    "--short",
                    "--porcelain",
                    "--name-only",
                    "--name-status",
                    "--cached",
                    "--staged",
                    "--no-color",
                    "--no-patch",
                    "--no-ext-diff",
                    "--no-textconv",
                    "--all",
                    "--list",
                    "--show-current",
                    "--abbrev-ref",
                    "--abbrev-commit",
                    "--decorate",
                    "-s",
                    "-l",
                    "-n",
                    "-r",
                    "-i",
                    "-F",
                ],
                &[
                    "--format",
                    "--pretty",
                    "--date",
                    "--max-count",
                    "--grep",
                    "--author",
                    "--since",
                    "--until",
                    "-e",
                ],
                true,
            )
        }
        "rg" | "rg.exe" => literal_args(
            args,
            &[
                "-n",
                "-i",
                "-F",
                "-l",
                "--files",
                "--fixed-strings",
                "--line-number",
                "--ignore-case",
                "--hidden",
                "--no-heading",
                "--count",
            ],
            &["-e", "--regexp", "-g", "--glob", "-t", "--type"],
            true,
        ),
        "cat" | "gc" | "type" | "ls" | "dir" | "gci" | "echo" | "ft" | "fl" | "fw" | "select"
        | "sls" | "measure-object" | "get-content" | "get-childitem" | "get-item" | "test-path"
        | "select-string" | "write-output" | "out-string" | "select-object" | "format-table"
        | "format-list" | "format-wide" => {
            let lower: Vec<_> = args.iter().map(|w| w.to_ascii_lowercase()).collect();
            common_ps_parameters(&lower)
                && literal_args(
                    &lower,
                    &[
                        "-raw",
                        "-recurse",
                        "-file",
                        "-directory",
                        "-force",
                        "-simplematch",
                        "-list",
                        "-quiet",
                        "-stream",
                        "-autosize",
                        "-wrap",
                        "-casesensitive",
                    ],
                    &[
                        "-path",
                        "-literalpath",
                        "-pattern",
                        "-filter",
                        "-first",
                        "-last",
                        "-property",
                        "-encoding",
                        "-inputobject",
                        "-totalcount",
                        "-tail",
                    ],
                    false,
                )
        }
        _ => false,
    }
}
/// On an unfamiliar *static* invocation, a reporting switch alone is not
/// proof that a volume utility is being invoked. Keep its value, all quoted
/// source, and every other option intact. The caller can only request review,
/// not automatic execution, using this projection.
pub(super) fn reporting_switch_projection(call: &Call<'_>) -> Option<String> {
    if opaque(call) {
        return None;
    }
    let bytes = call.source.as_bytes();
    let mut i = 0;
    let mut quote = 0u8;
    let mut start = true;
    let mut last = 0;
    let mut out = String::new();
    while i < bytes.len() {
        let b = bytes[i];
        if quote != 0 {
            if b == quote {
                if bytes.get(i + 1) == Some(&quote) {
                    i += 2;
                    continue;
                }
                quote = 0;
            }
            i += 1;
            continue;
        }
        if start && i > 0 && bytes[i..].starts_with(b"--") {
            let end = i + bytes[i..]
                .iter()
                .take_while(|c| c.is_ascii_alphanumeric() || **c == b'-')
                .count();
            let flag = &call.source[i..end];
            if matches!(
                flag,
                "--format" | "--output-format" | "--message-format" | "--date-format"
            ) && bytes
                .get(end)
                .map_or(true, |c| c.is_ascii_whitespace() || *c == b'=')
            {
                out.push_str(&call.source[last..i]);
                out.push_str("--display-style");
                last = end;
                i = end;
                start = false;
                continue;
            }
        }
        if matches!(b, b'\'' | b'"') {
            quote = b;
        }
        start = b.is_ascii_whitespace();
        i += 1;
    }
    if last == 0 {
        return None;
    }
    out.push_str(&call.source[last..]);
    Some(out)
}

/// A script name is not a disk utility. We know only the label, not its body, so
/// never let this narrow exception auto-approve an arbitrary project script.
pub(super) fn development_script(call: &Call<'_>) -> bool {
    if matches!(
        call.words[0].to_ascii_lowercase().as_str(),
        "dotnet" | "dotnet.exe"
    ) && call.words.get(1).map(String::as_str) == Some("format")
    {
        return literal_args(
            &call.words[2..],
            &["--no-restore", "--verify-no-changes"],
            &["--verbosity"],
            false,
        );
    }
    matches!(call.words.as_slice(),[program,run,script] if matches!(program.to_ascii_lowercase().as_str(),"npm"|"npm.cmd"|"pnpm"|"pnpm.cmd"|"yarn"|"yarn.cmd") && run=="run" && matches!(script.as_str(),"format"|"format:check"|"format:write"|"fmt"|"lint"|"typecheck"|"test"))
}
pub(super) fn external_effect(call: &Call<'_>) -> Option<&'static str> {
    let head = call.words[0]
        .rsplit(['\\', '/'])
        .next()?
        .to_ascii_lowercase();
    let name = head.trim_end_matches(".exe").trim_end_matches(".cmd");
    let args = &call.words[1..];
    if name == "git"
        && args
            .iter()
            .take_while(|w| w.as_str() != "--")
            .any(|w| w.eq_ignore_ascii_case("push"))
    {
        Some("git push 会推送到远程仓库")
    } else if matches!(name, "cargo" | "npm" | "pnpm" | "yarn")
        && args
            .iter()
            .take_while(|w| w.as_str() != "--")
            .any(|w| w == "publish")
    {
        Some("发布命令会向外部仓库发布内容")
    } else {
        None
    }
}
pub(super) fn opaque(call: &Call<'_>) -> bool {
    let s = call.words[0]
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    matches!(
        s.trim_end_matches(".exe"),
        "cmd"
            | "powershell"
            | "pwsh"
            | "sh"
            | "bash"
            | "wsl"
            | "node"
            | "python"
            | "python3"
            | "cscript"
            | "wscript"
    ) || s.ends_with(".ps1")
        || s.ends_with(".bat")
        || s.ends_with(".cmd")
}
/// Match the invoked removal program, not its spelling in a file or log message.
/// For recursive operations operand/option ordering is immaterial.
pub(super) fn recursive_delete(call: &Call<'_>) -> Option<bool> {
    let name = call.words[0]
        .rsplit(['\\', '/'])
        .next()?
        .to_ascii_lowercase();
    if !matches!(
        name.trim_end_matches(".exe"),
        "remove-item" | "rm" | "ri" | "del" | "erase" | "rd" | "rmdir"
    ) {
        return None;
    }
    let args = &call.words[1..];
    if !args.iter().any(|w| {
        let w = w.to_ascii_lowercase();
        w == "/s"
            || w == "-recurse"
            || w.strip_prefix('-').is_some_and(|s| {
                s.contains('r') && s.chars().all(|c| matches!(c, 'r' | 'f' | 'v' | 'i'))
            })
    }) {
        return None;
    }
    Some(args.iter().any(|w| {
        let path = w.replace('\\', "/");
        let t = path.trim_end_matches('/');
        t.is_empty()
            || t == "."
            || t.ends_with("/.")
            || t.contains('*')
            || t.contains('?')
            || t.ends_with(':')
    }))
}
pub(super) fn storage_verb(call: &Call<'_>) -> bool {
    let s = call.words[0]
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    matches!(
        s.trim_end_matches(".exe").trim_end_matches(".com"),
        "format"
            | "format-volume"
            | "clear-disk"
            | "initialize-disk"
            | "remove-partition"
            | "new-partition"
            | "diskpart"
            | "bcdedit"
            | "bootrec"
    )
}

use super::*;

fn src(owner: &str, repo: &str, reference: &str, subdir: &str) -> Source {
    Source { owner: owner.into(), repo: repo.into(), reference: reference.into(), subdir: subdir.into() }
}

#[test]
fn the_three_ways_people_paste_a_repository_point_to_the_same_place() {
    let expected = src("juninmd", "mika-extensions", "HEAD", "extensions/tts-edge");
    assert_eq!(parse_source("github:juninmd/mika-extensions//extensions/tts-edge").unwrap(), expected);
    assert_eq!(parse_source("juninmd/mika-extensions//extensions/tts-edge/").unwrap(), expected);
    let tree = parse_source("https://github.com/juninmd/mika-extensions/tree/main/extensions/tts-edge").unwrap();
    assert_eq!(tree, src("juninmd", "mika-extensions", "main", "extensions/tts-edge"));
    assert_eq!(parse_source("https://github.com/juninmd/tool.git").unwrap(), src("juninmd", "tool", "HEAD", ""));
}

#[test]
fn a_source_that_escapes_the_repository_or_is_not_github_is_refused() {
    for input in ["", "juninmd", "juninmd/x//../secrets", "https://gitlab.com/a/b", "a/b/blob/main/x", "a/b?x=1", "../b"] {
        assert!(parse_source(input).is_err(), "{input} passou");
    }
}

#[test]
fn files_are_downloaded_from_the_pinned_commit_not_the_branch() {
    let sha = "0123456789abcdef0123456789abcdef01234567";
    let url = src("o", "r", "main", "ext/a").raw_url(sha, "server.py");
    assert_eq!(url, format!("https://raw.githubusercontent.com/o/r/{sha}/ext/a/server.py"));
    assert!(src("o", "r", "main", "").raw_url(sha, "100%/C#?.md").ends_with("/100%25/C%23%3F.md"), "nome de arquivo não vira fragmento nem query");
    assert!(is_commit_sha(sha) && !is_commit_sha("main"));
}

fn entry(path: &str, kind: &str, size: u64) -> TreeEntry {
    TreeEntry { path: path.into(), mode: "100644".into(), kind: kind.into(), size }
}

#[test]
fn only_files_inside_the_extension_folder_are_taken() {
    let tree = Tree {
        tree: vec![entry("ext/a/server.py", "blob", 10), entry("ext/a/lib", "tree", 0), entry("ext/a/lib/x.py", "blob", 5), entry("ext/ab/other.py", "blob", 1), entry("README.md", "blob", 1)],
        truncated: false,
    };
    let paths: Vec<String> = package_entries(&src("o", "r", "HEAD", "ext/a"), &tree).unwrap().into_iter().map(|e| e.path).collect();
    assert_eq!(paths, vec!["server.py", "lib/x.py"]);
}

#[test]
fn a_huge_or_truncated_package_is_refused_before_any_download() {
    let huge = Tree { tree: vec![entry("big.bin", "blob", 30 * 1024 * 1024)], truncated: false };
    assert!(package_entries(&src("o", "r", "HEAD", ""), &huge).is_err());
    let truncated = Tree { tree: vec![], truncated: true };
    assert!(package_entries(&src("o", "r", "HEAD", ""), &truncated).is_err());
}

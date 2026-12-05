//! Local extension imports are data copies, not installers. Only plain files under
//! the chosen directory are eligible; do not recurse into the destination or junctions.
use crate::error::{AppError, AppResult};
use crate::files::path_is_within;
use std::{fs, io::Read, path::Path};
use walkdir::WalkDir;

fn linked(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return true;
        }
    }
    meta.file_type().is_symlink()
}
pub fn manifest(dir: &Path, filename: &str) -> AppResult<String> {
    let file = dir.join(filename);
    let meta = fs::symlink_metadata(&file)?;
    if linked(&meta)
        || !meta.is_file()
        || !path_is_within(&dir.canonicalize()?, &file.canonicalize()?)
    {
        return Err(AppError::msg("扩展清单必须是包内的普通文件"));
    }
    let mut bytes = Vec::new();
    fs::File::open(file)?
        .take(512 * 1024 + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() > 512 * 1024 {
        return Err(AppError::msg("扩展清单超过 512KB"));
    }
    String::from_utf8(bytes).map_err(|_| AppError::msg("扩展清单需要使用 UTF-8 编码"))
}
pub fn check_digest(expected: Option<&str>, actual: &str) -> AppResult<()> {
    if expected.is_some_and(|value| value != actual) {
        return Err(AppError::msg("清单自预览后已改变，请重新选择并核对"));
    }
    Ok(())
}
pub fn copy_tree(source: &Path, target: &Path, max_files: usize, max_bytes: u64) -> AppResult<()> {
    let root = source.canonicalize()?;
    let parent = target
        .parent()
        .ok_or_else(|| AppError::msg("无效的安装目标"))?
        .canonicalize()?;
    if path_is_within(&root, &parent) {
        return Err(AppError::msg("不能将扩展复制到自身目录内"));
    }
    fs::create_dir(target)?; // A fresh UUID, never an existing installation.
    let result = (|| -> AppResult<()> {
        let mut entries = 0;
        let mut count = 0;
        let mut total = 0u64;
        let iter = WalkDir::new(&root)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                e.depth() == 0
                    || (!e.file_type().is_symlink()
                        && !(e.file_type().is_dir()
                            && [
                                ".git",
                                "node_modules",
                                "target",
                                "dist",
                                "__pycache__",
                                ".venv",
                            ]
                            .contains(&e.file_name().to_str().unwrap_or("")))
                        && !fs::symlink_metadata(e.path()).is_ok_and(|m| linked(&m)))
            });
        for item in iter {
            let e = item.map_err(|_| AppError::msg("无法完整读取扩展目录"))?;
            if e.depth() == 0 {
                continue;
            }
            entries += 1;
            if e.depth() > 64 || entries > max_files * 4 {
                return Err(AppError::msg("扩展目录层级或条目过多"));
            }
            let path = e.path();
            let meta = fs::symlink_metadata(path)?;
            if linked(&meta) || !path_is_within(&root, &path.canonicalize()?) {
                return Err(AppError::msg("扩展目录在复制期间发生变化"));
            }
            let dst = target.join(
                path.strip_prefix(&root)
                    .map_err(|_| AppError::msg("无效的包路径"))?,
            );
            if meta.is_dir() {
                fs::create_dir(&dst)?;
                continue;
            }
            if !meta.is_file() {
                continue;
            }
            count += 1;
            if count > max_files || meta.len() > max_bytes - total {
                return Err(AppError::msg("扩展文件数量或总大小超出限制"));
            }
            let n = std::io::copy(
                &mut fs::File::open(path)?.take(max_bytes - total + 1),
                &mut fs::File::create(dst)?,
            )?;
            total += n;
            if total > max_bytes {
                return Err(AppError::msg("扩展复制超过大小限制"));
            }
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(target);
    }
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recursive_import_and_partial_copy_are_rejected() {
        let t = tempfile::tempdir().unwrap();
        let src = t.path().join("src");
        fs::create_dir(&src).unwrap();
        fs::write(src.join("a"), "more than one byte").unwrap();
        assert!(copy_tree(&src, &src.join("copy"), 10, 100).is_err());
        let to = t.path().join("copy");
        assert!(copy_tree(&src, &to, 10, 1).is_err());
        assert!(!to.exists());
    }
}

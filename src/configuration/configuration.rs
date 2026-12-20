use dprint_core::configuration::NewLineKind;
use serde::Deserialize;
use serde::Serialize;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Configuration {
  pub use_tabs: bool,
  pub indent_width: u8,
  pub new_line_kind: NewLineKind,
  pub space_around_brackets: bool,
  pub let_on_new_line: bool,
  pub preserve_one_line_attr_sets: bool,
  pub if_then_on_one_line: bool,
  pub strict: bool,
  pub concat_without_indent: bool,
  pub indent_arguments: bool,
  pub semicolon_on_new_line: bool,
}

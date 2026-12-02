#!/usr/bin/env python3
import re
import sys
from pathlib import Path

project_dir = Path(sys.argv[1])
projects = list(project_dir.rglob("project.pbxproj"))
if len(projects) != 1:
    raise SystemExit(f"Expected one Xcode project in {project_dir}, found {len(projects)}")

project_file = projects[0]
contents = project_file.read_text()


def target_configuration_ids(target_name):
    target_match = re.search(
        rf"([A-F0-9]+) /\* {re.escape(target_name)} \*/ = \{{\s*isa = PBXNativeTarget;.*?buildConfigurationList = ([A-F0-9]+)",
        contents,
        re.S,
    )
    if not target_match:
        raise SystemExit(f"Could not find target {target_name!r}")
    list_id = target_match.group(2)
    list_match = re.search(
        rf"(?m)^\s*{list_id} /\* Build configuration list for PBXNativeTarget \"[^\"]+\" \*/ = \{{\s*isa = XCConfigurationList;.*?buildConfigurations = \((.*?)\);",
        contents,
        re.S,
    )
    if not list_match:
        raise SystemExit(f"Could not find build configurations for {target_name!r}")
    return re.findall(r"([A-F0-9]+) /\* (?:Debug|Release) \*/", list_match.group(1))


app_configs = target_configuration_ids("NovelVoice")
extension_configs = target_configuration_ids("NovelVoice Extension")
app_bundle_ids = []
for config_id in app_configs:
    match = re.search(
        rf"{config_id} /\* (?:Debug|Release) \*/ = \{{.*?PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);",
        contents,
        re.S,
    )
    if match:
        app_bundle_ids.append(match.group(1).strip())
if not app_bundle_ids or len(set(app_bundle_ids)) != 1:
    raise SystemExit("Could not determine one app bundle identifier")
extension_bundle_id = f"{app_bundle_ids[0]}.Extension"
for config_id in extension_configs:
    pattern = rf"({config_id} /\* (?:Debug|Release) \*/ = \{{.*?PRODUCT_BUNDLE_IDENTIFIER = )[^;]+;"
    contents, count = re.subn(pattern, rf"\g<1>{extension_bundle_id};", contents, count=1, flags=re.S)
    if count != 1:
        raise SystemExit("Could not set the Safari extension bundle identifier")

contents, target_count = re.subn(
    r"IPHONEOS_DEPLOYMENT_TARGET\s*=\s*[^;]+;",
    "IPHONEOS_DEPLOYMENT_TARGET = 15.4;",
    contents,
)
if target_count == 0:
    raise SystemExit("Could not set the iOS deployment target in project.pbxproj")

key = "INFOPLIST_KEY_NSLocalNetworkUsageDescription"
if key not in contents:
    marker = "IPHONEOS_DEPLOYMENT_TARGET = 15.4;"
    if marker not in contents:
        raise SystemExit("Could not add the Local Network usage description to the generated app target")
    contents = contents.replace(
        marker,
        marker + '\n\t\t\t\t' + key + ' = "NovelVoice connects to the translator running on your Mac over Wi-Fi.";',
    )

project_file.write_text(contents)
print(f"Configured iOS 15.4, Safari extension ID, and Local Network access in {project_file}")

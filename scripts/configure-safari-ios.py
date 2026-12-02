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
print(f"Configured iOS 15.4 and Local Network access in {project_file}")

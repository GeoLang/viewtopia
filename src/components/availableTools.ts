import { HAS_SERVER } from '../lib/deployment';
import { TOOL_MENU_GROUPS, type ToolMenuGroup, type ToolMenuItem } from './toolMenus';

export const AVAILABLE_TOOL_GROUPS: ToolMenuGroup[] = TOOL_MENU_GROUPS.map(({ group, sections }) => ({
  group,
  sections: sections.map((items) => items.filter(({ service }) => HAS_SERVER || !service)),
}));

export const AVAILABLE_TOOLS: ToolMenuItem[] = AVAILABLE_TOOL_GROUPS.flatMap(({ sections }) => sections.flat());

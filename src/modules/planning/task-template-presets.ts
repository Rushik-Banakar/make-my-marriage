import type { TaskTemplate, TemplateItem } from "@/modules/planning/task-template-schema";

const presets: [string, string, [string, string, number, TemplateItem["priority"]][]][] = [
  ["engagement", "Engagement", [
    ["rings", "Confirm rings and ring trays", -21, "high"],
    ["photo", "Book the photographer", -30, "high"],
    ["guest-flow", "Confirm the ceremony and guest arrival schedule", -7, "medium"],
  ]],
  ["mehendi", "Mehendi", [
    ["artists", "Book the henna artists", -30, "high"],
    ["venue", "Confirm the Mehendi venue and seating", -21, "high"],
    ["supplies", "Finalize henna supplies and lighting", -7, "medium"],
    ["refreshments", "Confirm refreshments and serving times", -5, "medium"],
  ]],
  ["haldi", "Haldi", [
    ["supplies", "Arrange turmeric paste, bowls, and towels", -7, "high"],
    ["flowers", "Confirm floral decor and petals", -10, "medium"],
    ["cleanup", "Plan the water and cleanup station", -3, "medium"],
  ]],
  ["sangeet", "Sangeet", [
    ["run-sheet", "Finalize the performance order", -10, "high"],
    ["rehearsal", "Schedule the final rehearsal", -7, "medium"],
    ["sound", "Confirm the music and sound check", -3, "high"],
  ]],
  ["wedding", "Wedding ceremony", [
    ["officiant", "Confirm the officiant and ceremony schedule", -30, "high"],
    ["rituals", "Prepare supplies for the ceremony rituals", -10, "high"],
    ["venue", "Confirm the ceremony layout and seating", -7, "medium"],
    ["arrival", "Share arrival instructions with the wedding party", -3, "medium"],
  ]],
  ["reception", "Reception", [
    ["menu", "Finalize the catering menu and headcount", -10, "high"],
    ["seating", "Confirm the seating plan", -5, "medium"],
    ["run-sheet", "Confirm the reception run of show", -3, "high"],
  ]],
];

export const systemTaskTemplates: TaskTemplate[] = presets.map(([id, eventType, items]) => ({
  id, eventType, name: eventType + " checklist", scope: "system", version: 1,
  items: items.map(([key, title, relativeDueDays, priority]) => ({ key, title, relativeDueDays, priority })),
}));

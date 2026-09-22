import { FieldType, FormConfiguration, JournalConfiguration } from "./types.js";

export function createDefaultDayformConfiguration(): FormConfiguration {
  return {
    id: crypto.randomUUID(),
    groups: [
      {
        id: crypto.randomUUID(),
        name: "Default Dayform Group",
        fields: [
          {
            id: crypto.randomUUID(),
            name: "Default Dayform Text Field",
            label: "Default Dayform Text Field",
            summary: false,
            type: FieldType.Text,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Dayform Number Field",
            label: "Default Dayform Number Field",
            summary: false,
            type: FieldType.Number,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Dayform Boolean Field",
            label: "Default Dayform Boolean Field",
            summary: false,
            type: FieldType.Boolean,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Dayform Multiselect Field",
            label: "Default Dayform Multiselect Field",
            summary: false,
            type: FieldType.Multiselect,
            options: ["Option 1", "Option 2", "Option 3"],
          },
          {
            id: crypto.randomUUID(),
            name: "Default Dayform Mood Field",
            label: "Mood",
            summary: true,
            type: FieldType.Mood,
            max: 5,
          },
        ],
      },
    ],
  };
}

export function createDefaultQuickformConfiguration(): FormConfiguration {
  return {
    id: crypto.randomUUID(),
    groups: [
      {
        id: crypto.randomUUID(),
        name: "Default Quickform Group",
        fields: [
          {
            id: crypto.randomUUID(),
            name: "Default Quickform Text Field",
            label: "Default Quickform Text Field",
            summary: false,
            type: FieldType.Text,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Quickform Number Field",
            label: "Default Quickform Number Field",
            summary: false,
            type: FieldType.Number,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Quickform Boolean Field",
            label: "Default Quickform Boolean Field",
            summary: false,
            type: FieldType.Boolean,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Quickform Multiselect Field",
            label: "Default Quickform Multiselect Field",
            summary: false,
            type: FieldType.Multiselect,
            options: ["Option 1", "Option 2", "Option 3"],
          },
          {
            id: crypto.randomUUID(),
            name: "Default Quickform Mood Field",
            label: "Mood",
            summary: true,
            type: FieldType.Mood,
            max: 5,
          },
        ],
      },
    ],
  };
}

export function createDefaultJournal(): JournalConfiguration {
  return {
    id: crypto.randomUUID(),
    name: "Default Journal",
    dailyFormConfiguration: createDefaultDayformConfiguration(),
    quickFormConfiguration: createDefaultQuickformConfiguration(),
  };
}
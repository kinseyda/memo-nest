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
            type: FieldType.Text,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Dayform Number Field",
            label: "Default Dayform Number Field",
            type: FieldType.Number,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Dayform Boolean Field",
            label: "Default Dayform Boolean Field",
            type: FieldType.Boolean,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Dayform Multiselect Field",
            label: "Default Dayform Multiselect Field",
            type: FieldType.Multiselect,
            options: ["Option 1", "Option 2", "Option 3"],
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
            type: FieldType.Text,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Quickform Number Field",
            label: "Default Quickform Number Field",
            type: FieldType.Number,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Quickform Boolean Field",
            label: "Default Quickform Boolean Field",
            type: FieldType.Boolean,
          },
          {
            id: crypto.randomUUID(),
            name: "Default Quickform Multiselect Field",
            label: "Default Quickform Multiselect Field",
            type: FieldType.Multiselect,
            options: ["Option 1", "Option 2", "Option 3"],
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
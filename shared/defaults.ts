import { FieldType, FormConfiguration, JournalConfiguration } from "./types.js";

export const defaultDayformConfiguration: FormConfiguration = {
  id: "default-dayform-configuration",
  groups: [
    {
      id: "default-dayform-group",
      name: "Default Dayform Group",
      fields: [
        {
          id: "default-dayform-field-1-id",
          name: "Default Dayform Field 1 Name",
          label: "Default Dayform Field 1 Label",
          type: FieldType.Text,
        },
      ],
    },
  ],
};

export const defaultQuickformConfiguration: FormConfiguration = {
  id: "default-quickform-configuration",
  groups: [
    {
      id: "default-quickform-group",
      name: "Default Quickform Group",
      fields: [
        {
          id: "default-quickform-field-1-id",
          name: "Default Quickform Field 1 Name",
          label: "Default Quickform Field 1 Label",
          type: FieldType.Text,
        },
      ],
    },
  ],
};

export const defaultJournal: JournalConfiguration = {
  id: "default-journal-id",
  name: "Default Journal",
  dailyFormConfiguration: defaultDayformConfiguration,
  quickFormConfiguration: defaultQuickformConfiguration,
};

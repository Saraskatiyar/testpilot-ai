export const TITLE_MAX_LENGTH = 200;
export const DESCRIPTION_MAX_LENGTH = 5000;

export function validateRequirement({ title, description }) {
  const errors = {};

  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const cleanDescription =
    typeof description === "string" ? description.trim() : "";

  if (!cleanTitle) {
    errors.title = "Title is required.";
  } else if (cleanTitle.length > TITLE_MAX_LENGTH) {
    errors.title = `Title must be ${TITLE_MAX_LENGTH} characters or fewer.`;
  }

  if (!cleanDescription) {
    errors.description = "Description is required.";
  } else if (cleanDescription.length > DESCRIPTION_MAX_LENGTH) {
    errors.description = `Description must be ${DESCRIPTION_MAX_LENGTH} characters or fewer.`;
  }

  return {
    errors,
    cleanTitle,
    cleanDescription,
    isValid: Object.keys(errors).length === 0,
  };
}

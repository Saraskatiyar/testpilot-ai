
const requirementService = require("../services/requirement.service");

// Create requirement
const createRequirement = (req, res) => {
    const { title, description } = req.body;

    // Validate data types
    if (
        typeof title !== "string" ||
        typeof description !== "string"
    ) {
        return res.status(400).json({
            status: "error",
            message: "Title and description must be strings"
        });
    }

    // Remove unnecessary spaces
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();

    // Validate empty values
    if (!cleanTitle || !cleanDescription) {
        return res.status(400).json({
            status: "error",
            message: "Title and description cannot be empty"
        });
    }

    // Call service
    const requirement = requirementService.createRequirement(
        cleanTitle,
        cleanDescription
    );

    return res.status(201).json({
        status: "success",
        message: "Requirement created successfully",
        data: requirement
    });
};

// Get all requirements
const getAllRequirements = (req, res) => {
    const requirements = requirementService.getAllRequirements();

    return res.status(200).json({
        status: "success",
        data: requirements
    });
};

// Export controller functions
module.exports = {
    createRequirement,
    getAllRequirements
};

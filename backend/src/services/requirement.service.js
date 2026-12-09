
const { randomUUID } = require("crypto");
const db = require("../config/database");

// Prepare SQL query for inserting requirements
const insertRequirement = db.prepare(`
    INSERT INTO requirements (
        id,
        title,
        description,
        created_at
    )
    VALUES (?, ?, ?, ?)
`);

// Prepare SQL query for retrieving requirements
const selectAllRequirements = db.prepare(`
    SELECT
        id,
        title,
        description,
        created_at AS createdAt
    FROM requirements
    ORDER BY created_at DESC
`);

// Create requirement
const createRequirement = (title, description) => {

    const requirement = {
        id: randomUUID(),
        title,
        description,
        createdAt: new Date().toISOString()
    };

    insertRequirement.run(
        requirement.id,
        requirement.title,
        requirement.description,
        requirement.createdAt
    );

    return requirement;
};

// Get all requirements
const getAllRequirements = () => {
    return selectAllRequirements.all();
};

module.exports = {
    createRequirement,
    getAllRequirements
};

const getHealth = (req, res) => {
    res.status(200).json({
        status: "success",
        message: "TestPilot AI backend is running"
    });
};

module.exports = {
    getHealth
};
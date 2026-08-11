const validateUserProfile = (req, res, next) => {
  const allowedFields = [
    "age",
    "gender",
    "state",
    "annualIncome",
    "occupation",
    "category",
    "education",
  ];

  const receivedFields = Object.keys(req.body); // Get the fields received in the request body

  const invalidFields = receivedFields.filter(
    (field) => !allowedFields.includes(field)
  );

  if (invalidFields.length > 0) {
    return res.status(400).json({
      success: false,
      message: "Invalid profile fields",
      fields: invalidFields,
    });
  }

  const { age, gender, state, annualIncome, occupation, category, education } =
    req.body;

  if (age !== undefined && (typeof age !== "number" || age < 0 || age > 120)) {
    return res.status(400).json({
      success: false,
      message: "Age must be a number between 0 and 120",
    });
  }

  if (
    annualIncome !== undefined &&
    (typeof annualIncome !== "number" || annualIncome < 0)
  ) {
    return res.status(400).json({
      success: false,
      message: "Annual income must be a non-negative number",
    });
  }

  const stringFields = {
    gender,
    state,
    occupation,
    category,
    education,
  };

  for (const [field, value] of Object.entries(stringFields)) {
    if (value !== undefined && typeof value !== "string") {
      return res.status(400).json({
        success: false,
        message: `${field} must be a string`,
      });
    }
  }

  next();
};

module.exports = validateUserProfile;
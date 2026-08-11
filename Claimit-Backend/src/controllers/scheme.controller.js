const Scheme = require("../models/Scheme.model");

const getAllSchemes = async (req, res) => {
  try {
    const {
      search,
      category,
      gender,
      state,
      occupation,
      casteCategory,
      education,
      income,
      featured,
      age,
      page = 1,
      limit = 10,
      sort = "newest",
    } = req.query;

    const pageNumber = Math.max(1, Number(page) || 1);
    const limitNumber = Math.min(
      50,
      Math.max(1, Number(limit) || 10)
    );

    const skip = (pageNumber - 1) * limitNumber;

    const query = {};
    let sortQuery = {};

    // -----------------------------
    // SORTING
    // -----------------------------

    if (sort === "newest") {
      sortQuery = { createdAt: -1 };
    } else if (sort === "oldest") {
      sortQuery = { createdAt: 1 };
    } else if (sort === "name-asc") {
      sortQuery = { name: 1 };
    } else if (sort === "name-desc") {
      sortQuery = { name: -1 };
    } else {
      sortQuery = { createdAt: -1 };
    }

    // -----------------------------
    // SEARCH
    // -----------------------------

    if (search) {
      query.$or = [
        {
          name: {
            $regex: search, // Case-insensitive regex search
            $options: "i",
          },
        },
        {
          "description.shortDescription": {
            $regex: search, 
            $options: "i",
          },
        },
        {
          "description.fullDescription": {
            $regex: search,
            $options: "i",
          },
        },
        {
          tags: {
            $regex: search,
            $options: "i",
          },
        },
      ];
    }

    // -----------------------------
    // SCHEME CATEGORY
    // -----------------------------

    if (category) {
      const categories = category
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (categories.length > 0) {
        query.category = {
          $in: categories,
        };
      }
    }

    // -----------------------------
    // GENDER ELIGIBILITY
    // -----------------------------

    if (gender) {
      query.$and = query.$and || [];

      query.$and.push({
        $or: [
          { "eligibility.gender": gender },
          { "eligibility.gender": { $size: 0 } },
          { "eligibility.gender": { $exists: false } },
        ],
      });
    }

    // -----------------------------
    // STATE ELIGIBILITY
    // -----------------------------

    if (state) {
      const states = state
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (states.length > 0) {
        query.$and = query.$and || [];

        query.$and.push({
          $or: [
            { "eligibility.states": { $in: states } },
            { "eligibility.states": { $size: 0 } },
            { "eligibility.states": { $exists: false } },
          ],
        });
      }
    }

    // -----------------------------
    // OCCUPATION ELIGIBILITY
    // -----------------------------

    if (occupation) {
      const occupations = occupation
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (occupations.length > 0) {
        query.$and = query.$and || [];

        query.$and.push({
          $or: [
            { "eligibility.occupations": { $in: occupations } },
            { "eligibility.occupations": { $size: 0 } },
            { "eligibility.occupations": { $exists: false } },
          ],
        });
      }
    }

    // -----------------------------
    // CASTE / CATEGORY ELIGIBILITY
    // -----------------------------

    if (casteCategory) {
      const casteCategories = casteCategory
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (casteCategories.length > 0) {
        query.$and = query.$and || [];

        query.$and.push({
          $or: [
            {
              "eligibility.casteCategories": {
                $in: casteCategories,
              },
            },
            {
              "eligibility.casteCategories": {
                $size: 0,
              },
            },
            {
              "eligibility.casteCategories": {
                $exists: false,
              },
            },
          ],
        });
      }
    }

    // -----------------------------
    // EDUCATION ELIGIBILITY
    // -----------------------------

    if (education) {
      const educationLevels = education
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (educationLevels.length > 0) {
        query.$and = query.$and || [];

        query.$and.push({
          $or: [
            {
              "eligibility.education": {
                $in: educationLevels,
              },
            },
            {
              "eligibility.education": {
                $size: 0,
              },
            },
            {
              "eligibility.education": {
                $exists: false,
              },
            },
          ],
        });
      }
    }

    // -----------------------------
    // AGE ELIGIBILITY
    // -----------------------------

    if (age !== undefined) {
      const ageNumber = Number(age);

      if (!Number.isNaN(ageNumber)) {
        query.$and = query.$and || [];

        query.$and.push(
          {
            $or: [
              {
                "eligibility.minAge": {
                  $exists: false,
                },
              },
              {
                "eligibility.minAge": {
                  $lte: ageNumber,
                },
              },
            ],
          },
          {
            $or: [
              {
                "eligibility.maxAge": {
                  $exists: false,
                },
              },
              {
                "eligibility.maxAge": {
                  $gte: ageNumber,
                },
              },
            ],
          }
        );
      }
    }

    // -----------------------------
    // INCOME ELIGIBILITY
    // -----------------------------

    if (income !== undefined) {
      const incomeNumber = Number(income);

      if (!Number.isNaN(incomeNumber)) {
        query.$and = query.$and || [];

        query.$and.push({
          $or: [
            {
              "eligibility.maxAnnualIncome": {
                $exists: false,
              },
            },
            {
              "eligibility.maxAnnualIncome": {
                $gte: incomeNumber,
              },
            },
          ],
        });
      }
    }

    // -----------------------------
    // FEATURED
    // -----------------------------

    if (featured !== undefined) {
      query.featured = featured === "true";
    }

    // -----------------------------
    // DATABASE QUERY
    // -----------------------------

    const [totalSchemes, schemes] = await Promise.all([
      Scheme.countDocuments(query),

      Scheme.find(query)
        .select(
          "_id name category estimatedBenefit description.shortDescription application.processingTime featured"
        )
        .sort(sortQuery)
        .skip(skip)
        .limit(limitNumber)
        .lean(),
    ]);

    const totalPages = Math.ceil(totalSchemes / limitNumber);

    const hasPreviousPage = pageNumber > 1;
    const hasNextPage = pageNumber < totalPages;

    res.status(200).json({
      success: true,
      message: "Schemes fetched successfully",
      schemes,
      pagination: {
        currentPage: pageNumber,
        limit: limitNumber,
        totalSchemes,
        totalPages,
        hasPreviousPage,
        hasNextPage,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const getSchemeById = async (req, res) => {
  const { id } = req.params;

  try {
    const scheme = await Scheme.findById(id);

    if (!scheme) {
      return res.status(404).json({
        success: false,
        message: "Scheme not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Scheme fetched successfully",
      scheme,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports = {
  getAllSchemes,
  getSchemeById,
};
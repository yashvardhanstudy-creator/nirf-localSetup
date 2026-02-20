require("dotenv").config();
const express = require("express");
const { Pool } = require("pg"); // Import Pool from 'pg'
const { insertQuery, createTableQuery, dbConnectInfo } = require("./constants");
const app = express();
const PORT = process.env.PORT || 3000;

const createYear = (year) => {
  return `${year}-${year + 1}`;
};



app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static("views"));
app.set("view engine", "ejs");

// PostgreSQL Connection Pool
const pool = new Pool(dbConnectInfo);

pool.on("error", (err) => {
  console.error("Unexpected error on idle client", err);
  process.exit(-1);
});

// Test the database connection
pool.connect((err, client, done) => {
  if (err) {
    console.error("Database connection failed:", err);
  } else {
    console.log("✅ Connected to PostgreSQL database");
  }
  done();
});

pool.query(createTableQuery, (err, res) => {
  if (err) {
    console.error("Error creating table:", err);
  } else {
    console.log("✅ Table 'nirf_form_data' ensured to exist.");
  }
});

app.get("/", (req, res) => {
  res.render("index.ejs");
});

app.get("/form", (req, res) => {
  res.render("preview.ejs", { forward: "./form" });
});

app.get("/view", (req, res) => {
  res.render("preview.ejs", { forward: "./view" });
});

app.post("/form", (req, res) => {
  const data = req.body;
  console.log("📥 Received Preview Request:", data);
  res.render("form.ejs", {
    data: req.body,
    createYear,
    currentYear: Number(data.year.slice(0, 4)),
  });
});

app.post("/view", (req, res) => {
  const data = req.body;
  console.log("📥 Received PreView Request:", data);

  pool.query(
    "SELECT * FROM public.nirf_form_data WHERE department = $1 AND year = $2",
    [data.department, data.year],
    (err, result) => {
      if (err) {
        console.error("Error fetching data:", err);
        res.status(500).send("Error fetching data");
      } else {
        if (result.rows.length === 0) {
          return res.render("index.ejs", {
            message: `No data found for the ${data.year} year and ${data.department} department.`,
          });
        }
        console.log("✅ Data fetched for view:", result.rows[0]);
        res.render("view.ejs", {
          currentYear: Number(data.year.slice(0, 4)),
          createYear,
          data: Object.values(result.rows[0]),
        });
      }
    },
  );
});

app.post("/submit", async (req, res) => {
  try {
    const data = Object.values(req.body);
    console.log("📥 Received Form Data:", data);

    const year = data[0];
    const department = data[1];

    // Check if record exists
    const checkQuery =
      "SELECT year FROM nirf_form_data WHERE year = $1 AND department = $2";
    const checkResult = await pool.query(checkQuery, [year, department]);

    let messageToUser;
    if (checkResult.rows.length > 0) {
      // Record exists, deleting existing record before inserting new data
      pool.query(
        "delete from nirf_form_data where year = $1 and department = $2",
        [year, department],
        (err, result) => {
          if (err) {
            console.error("Error deleting existing record:", err);
            res.status(500).send("Error updating data");
          } else {
            console.log("✅ Existing record deleted successfully.");
          }
        },
      );

      messageToUser = "Existing data updated successfully.";
    } else {
      messageToUser = "Data inserted successfully.";
    }

    const result = await pool.query(insertQuery, data);
    console.log(
      "✅ Database operation successful. Rows affected:",
      result.rowCount,
    );

    res.render("index.ejs", {
      message: messageToUser,
    });
  } catch (error) {
    console.error("❌ Error processing form data:", error);

    res.status(500).send("Error processing form data");
  }
});

app.get("/download", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM nirf_form_data");
    const rows = result.rows;

    if (rows.length === 0) {
      return res.status(200).send("No data to download.");
    }

    // Generate CSV header
    const header = Object.keys(rows[0]).join(",");

    // Generate CSV data rows
    const csvRows = rows.map((row) =>
      Object.values(row)
        .map((value) => {
          // Handle values that might contain commas or newlines by quoting them
          if (
            typeof value === "string" &&
            (value.includes(",") || value.includes("\n") || value.includes('"'))
          ) {
            return `"${value.replace(/"/g, '""')}"`;
          }
          return value;
        })
        .join(","),
    );

    const csvString = [header, ...csvRows].join("\n");

    res.header("Content-Type", "text/csv");
    res.header(
      "Content-Disposition",
      'attachment; filename="nirf_form_data.csv"',
    );
    res.status(200).send(csvString);
  } catch (error) {
    console.error("Error generating CSV for download:", error);
    res.status(500).send("Error generating CSV for download.");
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});

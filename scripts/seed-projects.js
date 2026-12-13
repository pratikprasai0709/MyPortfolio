require("dotenv").config();

const mongoose = require("mongoose");
const { connectDatabase } = require("../backend/database");
const Project = require("../backend/models/Project");

async function seedProjects() {
  await connectDatabase();
  const existing = await Project.countDocuments();
  if (existing) {
    console.log(`Database already contains ${existing} project(s); no sample was added.`);
    return;
  }

  await Project.create({
    title: "Hygiene in Early Childhood",
    label: "Educational poster · Canva",
    description: "An illustrated hand-washing poster and playful activity designed to introduce healthy routines to young children.",
    imageUrl: "/poster-preview.jpg",
    projectUrl: "/poster.pdf",
    published: true,
    sortOrder: 0,
  });
  console.log("Added the existing featured portfolio project to MongoDB.");
}

seedProjects()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

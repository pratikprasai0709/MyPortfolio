import React, { useEffect, useState } from "react";

const featuredProject = {
  title: "Hygiene in Early Childhood",
  label: "Educational poster · Canva",
  description: "An illustrated hand-washing poster and playful activity designed to introduce healthy routines to young children.",
  imageUrl: `${process.env.PUBLIC_URL}/poster-preview.jpg`,
  projectUrl: `${process.env.PUBLIC_URL}/poster.pdf`,
};

function Myprojects() {
  const [projects, setProjects] = useState([featuredProject]);

  useEffect(() => {
    let active = true;
    fetch("/api/projects")
      .then((response) => {
        if (!response.ok) throw new Error("Portfolio projects are not available yet.");
        return response.json();
      })
      .then((items) => {
        if (active && Array.isArray(items)) setProjects(items);
      })
      .catch(() => {
        // Keep the original featured project visible if the API is not configured yet.
      });

    return () => { active = false; };
  }, []);

  return (
    <section className="projects-container" id="projects" aria-labelledby="projects-title">
      <h1 id="projects-title">My Projects</h1>
      <p className="projects-intro">
        A selection of creative work I’ve designed.
      </p>
      {projects.length ? projects.map((project) => (
        <article className={`project-card${project.imageUrl ? "" : " no-preview"}`} key={project.id || project.title}>
          {project.imageUrl ? (
            <a
              className="project-preview"
              href={project.projectUrl || project.imageUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${project.title}`}
            >
              <img src={project.imageUrl} alt={`${project.title} preview`} loading="lazy" />
            </a>
          ) : null}
          <div className="project-details">
            {project.label ? <p className="project-label">{project.label}</p> : null}
            <h2>{project.title}</h2>
            <p>{project.description}</p>
            {project.projectUrl ? (
              <a className="project-link" href={project.projectUrl} target="_blank" rel="noreferrer">
                View project <span aria-hidden="true">↗</span>
              </a>
            ) : null}
          </div>
        </article>
      )) : <p className="projects-empty">New projects are on the way.</p>}
    </section>
  );
}

export default Myprojects;


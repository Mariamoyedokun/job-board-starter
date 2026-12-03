const jobsList = document.getElementById("jobs");
const savedList = document.getElementById("saved");
const savedEmpty = document.getElementById("saved-empty");
const message = document.getElementById("message");
const search = document.getElementById("search");

// The ids of the jobs that are saved right now, so each Save button knows its state.
let savedIds = new Set();

// Calls the API and returns the JSON. If the server answers with an error,
// its message becomes the error we show the student.
async function api(path, options) {
  let res;
  try {
    res = await fetch(path, options);
  } catch {
    throw new Error("Could not reach the server. Is it running?");
  }
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Something went wrong");
  return body;
}

function showMessage(text) {
  message.textContent = text;
  message.hidden = !text;
}

function makeButton(label, jobTitle, onClick) {
  const button = document.createElement("button");
  button.textContent = label;
  button.setAttribute("aria-label", `${label} ${jobTitle}`);
  button.addEventListener("click", onClick);
  return button;
}

// One list item: the job's text on the left and its button on the right.
function makeItem(job, button) {
  const li = document.createElement("li");
  const text = document.createElement("span");
  text.textContent = `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
  li.append(text, button);
  return li;
}

async function showJobs(query = "") {
  const jobs = await api(`/api/jobs?q=${encodeURIComponent(query)}`);
  jobsList.innerHTML = "";
  for (const job of jobs) {
    const isSaved = savedIds.has(job.id);
    const button = makeButton(isSaved ? "Saved" : "Save", job.title, () => saveJob(job.id));
    button.disabled = isSaved;
    jobsList.append(makeItem(job, button));
  }
}

async function showSaved() {
  const jobs = await api("/api/saved");
  savedIds = new Set(jobs.map((job) => job.id));
  savedList.innerHTML = "";
  for (const job of jobs) {
    savedList.append(makeItem(job, makeButton("Remove", job.title, () => removeJob(job.id))));
  }
  savedEmpty.hidden = jobs.length > 0;
}

// Saved first, because the Save buttons in the main list depend on it.
async function refresh() {
  await showSaved();
  await showJobs(search.value);
}

// Runs a change (save or remove), then redraws both lists so they match the
// server, even if the change failed.
async function change(request) {
  try {
    await request();
    showMessage("");
  } catch (err) {
    showMessage(err.message);
  }
  await refresh().catch((err) => showMessage(err.message));
}

function saveJob(jobId) {
  return change(() =>
    api("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId }),
    }),
  );
}

function removeJob(jobId) {
  return change(() => api(`/api/saved/${encodeURIComponent(jobId)}`, { method: "DELETE" }));
}

search.addEventListener("input", () => showJobs(search.value).catch((err) => showMessage(err.message)));
refresh().catch((err) => showMessage(err.message));
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// .github/workflows/deploy.yml runs the tests and the build on a pull request
// and deploys only from main. These pin the lines that keep a pull request
// away from AWS (there is no YAML parser here, so they read the text).

// Comment lines are dropped, so the checks read only what runs.
const workflow = (await readFile(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8"))
  .split("\n")
  .filter((line) => !line.trim().startsWith("#"))
  .join("\n");
const jobs = workflow.slice(workflow.indexOf("\njobs:\n"));
const build = jobs.slice(jobs.indexOf("\n  build:\n"), jobs.indexOf("\n  deploy:\n"));
const deploy = jobs.slice(jobs.indexOf("\n  deploy:\n"));
const head = workflow.slice(0, workflow.indexOf("\njobs:\n"));

test("the workflow runs on pull requests, pushes to main and by hand", () => {
  assert.match(head, /\non:\n  push:\n    branches: \[main\]\n  pull_request:\n  workflow_dispatch:\n/);
  assert.match(build, /- run: npm test\n/);
  assert.match(build, /- run: npm run build\n/);
});

test("the deploy job never runs for a pull request", () => {
  assert.ok(build.length > 0 && deploy.length > 0);
  assert.match(deploy, /\n    needs: build\n/);
  assert.match(deploy, /\n    if: github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/main'\n/);
});

test("everything that reaches AWS or the outside world is in the deploy job", () => {
  assert.match(head, /\npermissions:\n  contents: read\n/, "the workflow's own token only reads");
  for (const reach of ["id-token: write", "configure-aws-credentials", "role-to-assume", "deploy:aws", "vars.", "secrets."]) {
    assert.ok(!head.includes(reach) && !build.includes(reach), `${reach} is outside the deploy job`);
  }
  for (const reach of ["id-token: write", "configure-aws-credentials", "npm run deploy:aws"]) assert.ok(deploy.includes(reach), reach);
  assert.doesNotMatch(workflow, /pull_request_target/, "pull_request_target would hand a fork's code the base repo's token");
});

test("a pull request has its own concurrency group and cannot displace a deploy", () => {
  assert.ok(head.includes("group: ${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || 'deploy' }}"));
  assert.ok(head.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' }}"));
});

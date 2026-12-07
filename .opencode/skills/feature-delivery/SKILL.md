---
name: feature-delivery
description: >-
  Use when planning, scoping, splitting, or merging a Recyclarr feature that spans the server API
  and its clients (CLI, web UI): ordering backend, API, and client work into shippable units, or
  deciding what may reach `master` before a release. Triggers on "plan this feature", "slice
  this", "what ships first", "can this merge yet", or a feature needing a new or changed endpoint.
---

# Feature Delivery

Every client of the server API (CLI, web UI) ships independently, so a release can offer a
capability in one client before the other. Plan a feature as deliverable units in dependency order;
each unit reaches `master` complete.

## Units

1. First unit: the backend, its API contract, and at least one client that uses it. They may be
   separate commits but MUST reach `master` together, on one branch merged as one unit. An API
   released with no client becomes public before any client proves it; fixing it later breaks it.
2. Each further client is its own unit and merges alone once complete. Requiring every client in one
   unit lets the slowest client hold back the others.

## Planning

- Design the API contract from what every planned client needs, not only the first client. List
  those needs in the plan.
- Name each unit in the plan, its client, and the unit it depends on.
- When a unit's client is the web UI, load the `web-ui` skill before planning that unit; its UI
  spec and look-first workstream belong in the plan.

## Client work ahead of its API

Client work for an API not yet on `master` MUST NOT be reachable in a release. Keep it on its
branch, or merge it only where users cannot reach it, such as a web UI page that exists only in
Storybook with mocked data. Connect it to the app only in a unit that merges with its API or after
it.

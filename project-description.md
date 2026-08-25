# MemoNest

## Project Description

MemoNest is a self-hostable application for the web and
mobile devices. It allows users to log information such as their mood,
activities, thoughts, and other relevant data on a daily basis. The categories
and types of information that can be logged are customizable by the user,
allowing for a personalized journaling experience. For example, the user could
have a category for medications they take, common activities they do, or sleep
quality. The app will work offline and sync data when an internet connection is
available, ensuring that users can access and update their journal entries.

There are two main ways to enter data into the app, a daily form and an
quick form. Both forms are fully customizable by the user. The daily form
can be accessed at any point in the day and edited, then once the next day rolls
around the form is clean again. The quick form is blank every time it is
opened. Quick form submissions are associated with the day they are submitted.

The data is displayed on a grid. Each day is a small square, and the squares can
be arranged by month, or other arrangements. Each day shows its daily form and
its quick form submissions, and allows the user to edit them.

The daily and quick forms are both groups of groups of fields (no further
nesting). There are multiple possible field types, including different
picker-options. For example, a multi-select could be either a word cloud or a
drop down.

## Technology Description

The app uses a standard client-server architecture, with a backend server that
handles data storage and synchronization, and a frontend client that provides
the user interface for logging and viewing journal entries. tRPC is used for
communication between the frontend and backend, allowing for type-safe API
calls. 

The app runs as a Docker container. This container exposes ports for the backend
server and the frontend server. The container also houses a Keycloak server for
user authentication and authorization. The Keycloak server is configured to use
a local database for storing user credentials and other authentication-related
data. 

The backend server is built using Node.js and Express, exposing tRPC procedures.
Data is stored as regular JSON files in a directory, separated by user (an admin
user could theoretically access all users' data). 

The frontend client is cross-platform via Capacitor, accessible via web browsers
and via a mobile app. The frontend is built using Vue.js. Styles are created via
tailwind. The frontend app/browser will cache data changes locally via
IndexedDB, and sync with the backend server when an internet connection is
available. 

## Requirements

- The app must be self-hostable, allowing users to run it on their own servers.
  No third-party hosting services may be used. Security and privacy must be a
  top priority, ensuring that user data is protected from unauthorized access.
- The app must utilize Docker for deployment and development.
- The app must be accessible via web browsers and mobile devices.
- The app must allow users to log various types of information, such as mood,
  activities, thoughts, and other relevant data. The categories and types of
  information (i.e., boolean, text, numeric) that can be logged must be
  customizable by the user.
- The app must work offline and sync data when an internet connection is
  available.
- The app's data model must be easily exportable to a common format, such as
  JSON or CSV, to allow users to back up their data or import it into other
  applications.
- The app's data must be encrypted in transit and unencrypted at rest.

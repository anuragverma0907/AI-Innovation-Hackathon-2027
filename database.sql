CREATE DATABASE IF NOT EXISTS ssvgi_hackai;
USE ssvgi_hackai;

CREATE TABLE IF NOT EXISTS registrations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  leaderName VARCHAR(255) NOT NULL,
  leaderEmail VARCHAR(255) NOT NULL,
  leaderPhone VARCHAR(64) NOT NULL,
  leaderClass VARCHAR(16),
  institution VARCHAR(255) NOT NULL,
  institutionType VARCHAR(255),
  teamName VARCHAR(255) NOT NULL,
  category VARCHAR(64) NOT NULL DEFAULT 'School Level',
  members JSON NOT NULL,
  theme VARCHAR(255) NOT NULL,
  activity VARCHAR(255),
  projectTitle VARCHAR(255) NOT NULL,
  problemStatement TEXT NOT NULL,
  solution TEXT NOT NULL,
  projectUrl VARCHAR(2048),
  githubUrl VARCHAR(2048),
  technologyTools TEXT,
  expectedOutcome TEXT,
  proposalFileName VARCHAR(255),
  proposalFilePath TEXT,
  proposalMimeType VARCHAR(255),
  status VARCHAR(32) NOT NULL DEFAULT 'Pending',
  event VARCHAR(255),
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS registration_files (
  registrationId BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  originalName VARCHAR(255) NOT NULL,
  mimeType VARCHAR(255),
  fileData LONGBLOB NOT NULL,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS registration_file_chunks (
  registrationId BIGINT UNSIGNED NOT NULL,
  chunkIndex INT UNSIGNED NOT NULL,
  fileData MEDIUMBLOB NOT NULL,
  PRIMARY KEY (registrationId, chunkIndex),
  INDEX idx_registration_file_chunks_registration (registrationId)
);

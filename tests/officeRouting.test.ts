import assert from "node:assert/strict";
import test from "node:test";

import {
  detectOfficeTask,
  getEffectiveOfficeRouting,
  shouldApplyOfficeRouting
} from "../src/officeRouting";
import { createDefaultConfig } from "../src/config";

test("detects Excel workbook creation", () => {
  assert.equal(
    detectOfficeTask("Create an Excel workbook for the budget").category,
    "EXCEL"
  );
});

test("detects Python Excel parsing", () => {
  assert.equal(
    detectOfficeTask("Write Python code to parse an Excel file").category,
    "EXCEL"
  );
});

test("detects openpyxl errors", () => {
  assert.equal(detectOfficeTask("Fix this openpyxl error").category, "EXCEL");
});

test("does not treat generic pandas transformation as Office", () => {
  assert.equal(
    detectOfficeTask("Optimize this pandas transformation").officeTaskDetected,
    false
  );
});

test("detects pandas export to Excel", () => {
  assert.equal(
    detectOfficeTask("Export this pandas transformation to Excel").category,
    "EXCEL"
  );
});

test("detects Word document creation", () => {
  assert.equal(detectOfficeTask("Create a Word document").category, "WORD");
});

test("detects python-docx bug", () => {
  assert.equal(detectOfficeTask("Fix this python-docx script").category, "WORD");
});

test("does not treat generic word count as Word artifact", () => {
  assert.equal(detectOfficeTask("Add a word count feature").officeTaskDetected, false);
});

test("detects PowerPoint creation", () => {
  assert.equal(detectOfficeTask("Create a PowerPoint").category, "POWERPOINT");
});

test("detects python-pptx bug", () => {
  assert.equal(
    detectOfficeTask("Fix this python-pptx generation error").category,
    "POWERPOINT"
  );
});

test("does not treat generic presentation layer as PowerPoint", () => {
  assert.equal(
    detectOfficeTask("Refactor the presentation layer").officeTaskDetected,
    false
  );
});

test("category controls decide whether routing applies", () => {
  const config = {
    ...createDefaultConfig().officeRouting,
    enabled: true,
    excel: true,
    word: true,
    powerPoint: false
  };

  assert.equal(
    shouldApplyOfficeRouting(
      detectOfficeTask("Generate an .xlsx report"),
      getEffectiveOfficeRouting(config)
    ),
    true
  );
  assert.equal(
    shouldApplyOfficeRouting(
      detectOfficeTask("Generate a pptx deck"),
      getEffectiveOfficeRouting(config)
    ),
    false
  );
});

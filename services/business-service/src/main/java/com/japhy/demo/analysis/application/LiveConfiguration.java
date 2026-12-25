package com.japhy.demo.analysis.application;

/** Disabled when both fields are null. Issues contain only safe configuration guidance. */
public record LiveConfiguration(LiveProvider provider, String issue) {}

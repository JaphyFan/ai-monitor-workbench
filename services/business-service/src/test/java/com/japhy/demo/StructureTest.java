package com.japhy.demo;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModules;

class StructureTest {
    @Test void direction() {
        ApplicationModules.of(MonitorApplication.class).verify();
        var classes = new ClassFileImporter().importPackages("com.japhy.demo");
        noClasses().that().resideInAnyPackage("..interfaces..", "..application..")
                .should().dependOnClassesThat().resideInAnyPackage("..infrastructure..", "org.springframework.jdbc..")
                .check(classes);
        noClasses().that().resideInAPackage("..domain..")
                .should().dependOnClassesThat().resideInAnyPackage("..infrastructure..","..application..","..interfaces..","org.springframework..","java.sql..")
                .check(classes);
    }

    @Test void aiDependenciesStayInsideTheAdapter() {
        var classes = new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests())
                .importPackages("com.japhy.demo");
        noClasses().that().resideOutsideOfPackage("..analysis.infrastructure.ai..")
                .should().dependOnClassesThat().resideInAnyPackage("org.springframework.ai..", "com.openai..", "okhttp3..")
                .check(classes);
        noClasses().that().resideInAPackage("..analysis.infrastructure.ai..")
                .and().haveNameNotMatching(".*\\.ChatCompletionsAdapter(\\$.*)?")
                .should().dependOnClassesThat().resideInAnyPackage("org.springframework.ai.openai..", "com.openai..", "okhttp3..")
                .check(classes);
    }
}

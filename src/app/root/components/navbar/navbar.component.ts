import { Component, ChangeDetectionStrategy, HostListener } from "@angular/core";

/** Top navigation: links inline on wide screens, behind a menu button below Tailwind's lg breakpoint. */
@Component({
    standalone: false,
    selector: "arion-navbar",
    templateUrl: "./navbar.component.html",
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ["./navbar.component.scss"]
})
export class NavbarComponent {
    readonly links: { path: string; label: string }[] = [
        { path: "/monitor", label: "Monitor" },
        { path: "/experiment", label: "Experiments" },
        { path: "/sim-set", label: "SimSets" },
        { path: "/design-point", label: "Design points" },
        { path: "/org-config", label: "Org Configs" }
    ];
    isMenuOpen = false;

    toggleMenu(): void {
        this.isMenuOpen = !this.isMenuOpen;
    }

    closeMenu(): void {
        this.isMenuOpen = false;
    }

    @HostListener("document:keydown.escape")
    onEscape(): void {
        this.closeMenu();
    }
}

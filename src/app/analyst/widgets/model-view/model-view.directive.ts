import { ComponentRef, Directive, Input, OnChanges, OnDestroy, Type, ViewContainerRef } from "@angular/core";
import { Subscription } from "rxjs";

/**
 * Renders a model's own view component in a model-neutral host, from the model view registry (see model-views.ts):
 *   <ng-container *arionModelView="views.board; inputs: { boardDTO: orgConfig.board }"></ng-container>
 * Inputs are set by name; outputs are subscribed by name:
 *   <ng-container *arionModelView="views.simSetCreate; inputs: { simSet }; outputs: { simSetChange: onChange }">
 * Renders nothing when the model has no such view.
 */
@Directive({ selector: "[arionModelView]", standalone: true })
export class ModelViewDirective implements OnChanges, OnDestroy {
    @Input("arionModelView") view: Type<any> | null | undefined;
    @Input("arionModelViewInputs") inputs: { [name: string]: any } | null | undefined;
    @Input("arionModelViewOutputs") outputs: { [name: string]: (value: any) => void } | null | undefined;
    private _ref: ComponentRef<any> | null = null;
    private _type: Type<any> | null = null;
    private _subscriptions: Subscription[] = [];

    constructor(private viewContainer: ViewContainerRef) {}

    ngOnChanges(): void {
        if ((this.view ?? null) !== this._type) {
            this._clear();
            this._type = this.view ?? null;
            if (this._type) {
                this._ref = this.viewContainer.createComponent(this._type);
                for (const [name, handler] of Object.entries(this.outputs ?? {})) {
                    const emitter = this._ref.instance[name];
                    if (emitter && typeof emitter.subscribe === "function") this._subscriptions.push(emitter.subscribe(handler));
                }
            }
        }
        if (this._ref) for (const [name, value] of Object.entries(this.inputs ?? {})) this._ref.setInput(name, value);
    }

    ngOnDestroy(): void {
        this._clear();
    }

    private _clear(): void {
        this._subscriptions.forEach((s) => s.unsubscribe());
        this._subscriptions = [];
        this._ref?.destroy();
        this._ref = null;
        this.viewContainer.clear();
    }
}

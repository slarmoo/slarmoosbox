import { HTML } from "imperative-html/dist/esm/elements-strict";
import { SongDocument } from "./SongDocument"
import { SequenceSettings } from "../synth/synth";
import { ChangeAddNewSequence, ChangeSequenceValues } from "./changes";
import { ColorConfig } from "./ColorConfig";

const { canvas } = HTML;

export class SequenceEditor {
    public sequence: SequenceSettings;
    public originalSequence: SequenceSettings;

    private _undoHistoryState: number = 0;
    private _changeQueue: SequenceSettings[] = [];

    private _mouseX: number = 0;
    private _mouseY: number = 0;
    private _mouseDown: boolean = false;

    private canvasHeight: number = 156*4;
    private canvasWidth: number = 384*4;

    public canvas: HTMLCanvasElement;
    private renderedColor: string = "";



    constructor(private _doc: SongDocument, private sequenceIndex: number, private _interactable: boolean, scale: number = 3) {
        this.canvasHeight = 52 * scale;
        this.canvasWidth = 128 * scale;
        this.canvas = canvas({ width: this.canvasWidth, height: this.canvasHeight, style: "border:2px solid " + ColorConfig.uiWidgetBackground, id: "customSequenceDrawCanvas" });
        if (!this.sequenceIndex) this.sequenceIndex = 0;
        if (this.sequenceIndex >= this._doc.song.sequences.length) {
            this.sequence = new SequenceSettings();
            new ChangeAddNewSequence(this._doc, sequenceIndex);
        } else {
            this.sequence = this._doc.song.sequences[this.sequenceIndex].copy();
        }
        this.originalSequence = this.sequence.copy();
        if (_interactable) {
            this.canvas.addEventListener("pointerdown", this._onMouseDown);
            this.canvas.addEventListener("pointermove", this._onMouseMove);
            this.canvas.addEventListener("pointerup", this._whenCursorReleased);
            this.canvas.addEventListener("pointercancel", this._whenCursorReleased);
        }

        this.redrawCanvas();
        this.storeChange();
    }

    public storeChange = (): void => {
        // Check if change is unique compared to the current history state
        var sameCheck = true;
        if (this._changeQueue.length > 0) {
            sameCheck = this.sequence.isSame(this._changeQueue[this._undoHistoryState]);
        }
        
        if (sameCheck == false || this._changeQueue.length == 0) {
            // Create new branch in history, removing all after this in time
            
            this._undoHistoryState = 0;
            
            this._changeQueue.unshift(this.sequence.copy());
            
            // 32 undo max
            if (this._changeQueue.length > 32) {
                this._changeQueue.pop();
            }
        }
    }

    public undo = (): void => {
        // Go backward, if there is a change to go back to
        if (this._undoHistoryState < this._changeQueue.length - 1) {
            this._undoHistoryState++;
            this.sequence = this._changeQueue[this._undoHistoryState].copy();
            this.redrawCanvas();
        }
    }

    public redo = (): void => {
        // Go forward, if there is a change to go to
        if (this._undoHistoryState > 0) {
            this._undoHistoryState--;
            this.sequence = this._changeQueue[this._undoHistoryState].copy();
            this.redrawCanvas();
        }
    }

    public redrawCanvas(): void {
        const sequenceData: SequenceSettings = this._changeQueue[this._undoHistoryState];
        const renderColor: string = ColorConfig.getComputedChannelColor(this._doc.song, this._doc.channel).primaryNote;

        // Check if the data has changed from the last render.
        let needsRedraw: boolean = false;
        if (renderColor != this.renderedColor) {
            needsRedraw = true;
        } else {
            needsRedraw = !this.sequence.isSame(sequenceData)
        }
        if (!needsRedraw) {
            return;
        }

        var ctx = this.canvas.getContext("2d") as CanvasRenderingContext2D;

        // Black BG
        ctx.fillStyle = ColorConfig.getComputed("--editor-background");
        ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);

        //waveform
        ctx.fillStyle = renderColor;
        if (this.sequence.interpolated) {
            //draw trapezoids instead
            ctx.beginPath();
            ctx.moveTo(0, this.canvasHeight);
            ctx.lineTo(0, this.canvasHeight - this.sequence.values[0] / this.sequence.height * this.canvasHeight);
            for (let i: number = 0; i < this.sequence.length; i++) {
                const h: number = this.sequence.values[i] / this.sequence.height * this.canvasHeight;
                ctx.lineTo(i * this.canvasWidth / this.sequence.length, this.canvasHeight - h);
            }
            const h: number = !this.sequence.looped ? this.sequence.values[this.sequence.length-1] / this.sequence.height * this.canvasHeight : this.sequence.values[0] / this.sequence.height * this.canvasHeight;
            ctx.lineTo(this.canvasWidth, this.canvasHeight - h);
            ctx.lineTo(this.canvasWidth, this.canvasHeight);   
            ctx.closePath();
            ctx.fill();
        } else {
            for (let i: number = 0; i < this.sequence.length; i++) {
                const h: number = this.sequence.values[i] / this.sequence.height * this.canvasHeight;
                ctx.fillRect(i * this.canvasWidth / this.sequence.length, this.canvasHeight - h, this.canvasWidth / this.sequence.length + 1, h);
            }
        }

        if ((this._interactable && this.sequence.length <= 48 && this.sequence.height <= 48) || (this.sequence.length <= 16 && this.sequence.height <= 16)) { //larger sequences look really sparse when the divisor lines are rendered
            //horizontal divisor lines
            ctx.fillStyle = ColorConfig.getComputed("--editor-background");
            for (let i: number = 0; i < this.sequence.height; i++) {
                const h: number = i / this.sequence.height * this.canvasHeight;
                ctx.fillRect(0, h, this.canvasWidth, 1);
            }

            //vertical divisor lines
            ctx.fillStyle = ColorConfig.getComputed("--ui-widget-background");
            for (let i: number = 0; i < this.sequence.length; i++) {
                ctx.fillRect(i * this.canvasWidth / this.sequence.length, 0, 1, this.canvasHeight);
            }
        }
    }

    private _onCursorMove = (): void => {
        if (this._mouseDown) {

            if (this._mouseY < 0) this._mouseY = 0;
            if (this._mouseY > this.canvasHeight) this._mouseY = this.canvasHeight;

            const editSequenceIndex: number = this.sequence.interpolated ? Math.round(this._mouseX * this.sequence.length / this.canvasWidth) : Math.floor(this._mouseX * this.sequence.length / this.canvasWidth);

            this.sequence.values[editSequenceIndex] = Math.round(this.sequence.height - this._mouseY * this.sequence.height / this.canvasHeight);
            new ChangeSequenceValues(this._doc, this.sequenceIndex, this.sequence.values);

            this.redrawCanvas();
        }
    }

    private _onMouseDown = (event: PointerEvent): void => {
        event.preventDefault();
        this.canvas.setPointerCapture(event.pointerId)
        this._mouseDown = true;
        this._mouseX = (event.clientX || event.pageX) - this.canvas.getBoundingClientRect().left;
        this._mouseY = Math.floor((event.clientY || event.pageY) - this.canvas.getBoundingClientRect().top);

        // Allow single-click edit
        this._onCursorMove();
    }

    private _onMouseMove = (event: MouseEvent): void => {
        if (!this._mouseDown) return;
        this._mouseX = (event.clientX || event.pageX) - this.canvas.getBoundingClientRect().left;
        this._mouseY = Math.floor((event.clientY || event.pageY) - this.canvas.getBoundingClientRect().top);
        this._onCursorMove();
    }

    private _whenCursorReleased = (event: PointerEvent): void => {
        this.canvas.releasePointerCapture(event.pointerId);
        this._mouseDown = false;
        this.storeChange();
    }
}
"use client";

import { useState } from "react";
import { addRequestAction, createReservationAction } from "@/app/admin/reservations/actions";
import { LookupInput } from "@/components/lookup-input";
import { SubmitButton } from "@/components/submit-button";

export function NewReservationForm() {
  const [register, setRegister] = useState("");
  const [book, setBook] = useState({ id: "", title: "" });
  return (
    <form action={createReservationAction} className="card flex flex-col">
      <div className="card-header"><h2 className="card-title">New reservation</h2></div>
      <div className="grid gap-4 p-5">
        <div><label htmlFor="reserve-member" className="label">Member register number</label><LookupInput id="reserve-member" name="register_no" types={["member"]} value={register} onValueChange={setRegister} required className="field mono" placeholder="Type a name or register number" /></div>
        <div>
          <label htmlFor="reserve-book" className="label">Book</label>
          {/* Typing clears the chosen id, so only a book picked from the list can be submitted. */}
          <LookupInput id="reserve-book" types={["book"]} value={book.title} onValueChange={(title) => setBook({ id: "", title })} onSelect={(choice) => setBook({ id: choice.value, title: choice.label })} required placeholder="Type a title and pick it from the list" />
          <input type="hidden" name="book_id" value={book.id} />
          <p className="mt-1 text-xs text-muted">{book.id ? "Book selected." : "Only titles with every copy out can be reserved."}</p>
        </div>
      </div>
      <div className="card-footer mt-auto !justify-start"><SubmitButton disabled={!book.id}>Reserve book</SubmitButton></div>
    </form>
  );
}

export function BookRequestForm() {
  const [register, setRegister] = useState("");
  return (
    <form action={addRequestAction} className="card flex flex-col">
      <div className="card-header"><h2 className="card-title">Record a book request</h2></div>
      <div className="grid gap-4 p-5 sm:grid-cols-2">
        <div className="sm:col-span-2"><label htmlFor="request-member" className="label">Requested by (register number)</label><LookupInput id="request-member" name="register_no" types={["member"]} value={register} onValueChange={setRegister} required className="field mono" /></div>
        <div><label htmlFor="request-title" className="label">Title</label><input id="request-title" name="title" required minLength={2} maxLength={500} className="field" /></div>
        <div><label htmlFor="request-author" className="label">Author</label><input id="request-author" name="author" maxLength={300} className="field" /></div>
        <div className="sm:col-span-2"><label htmlFor="request-reason" className="label">Why it is needed</label><input id="request-reason" name="reason" maxLength={1000} className="field" /></div>
      </div>
      <div className="card-footer mt-auto !justify-start"><SubmitButton>Add request</SubmitButton></div>
    </form>
  );
}
